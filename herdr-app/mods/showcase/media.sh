#!/bin/sh
# Helper for the views. What differs between systems is in platform/<system>/tools.sh. A line
# "needs: <name>" among the errors says which program is missing.
#   media.sh root  <dir>                      repo root of dir (or dir), and "deep" or "shallow"
#   media.sh scan  <dir> <deep|shallow> <skip> <types>...  "mtime<TAB>size<TAB>path", newest first;
#                                             each argument is one kind ("png,jpg") with its own limit
#   media.sh facts <file>...                  the same for these files, without those that are gone
#   media.sh thumb <src> <out.png> <edge>     small picture for the list
#   media.sh full  <src> <out-without-ext>    copy to show: "<file name> <width> <height>"
#   media.sh bitmap <src> <out.bmp> <width> <height>  exactly that size, uncompressed
#   media.sh look  <src> <out.png> <edge> [seconds]  a picture of a video or document:
#                                             "<width> <height>", and the seconds of a video.
#                                             Gives up after so many seconds, or 30
#   media.sh page  <src> <out.png> <n>        one page of a PDF: "<width> <height> <page> <pages>"
#   media.sh text  <src>                      "all" or "cut", then the text as UTF-8
#   media.sh wave  <src> <bars> [copy.wav]    duration in seconds, then peaks from 0 to 100;
#                                             also decodes the sound to copy.wav if asked
#   media.sh play  <src> <from-seconds> <marker>  starts playing, prints the pid
#   media.sh stop  <pid> [marker]             stops a player started by "play"; creating the marker
#                                             stops every player that was given it, even a later one
#   media.sh open|reveal <file>               in the default app, or in the file manager
#   media.sh copy  <text>                     to the clipboard
#   media.sh language                         "ja" or "en"
#   media.sh hush                            stops every player
#   media.sh inbox <file> <pane>              notes the pane in <file>.pane; the file's mtime, then its lines
#   media.sh sweep <dir>...                   makes the folders, deletes files in them older than two days
here=$(cd "$(dirname "$0")" && pwd)
LIMIT=30
MAX_EDGE=4096
MAX_TEXT=65536
tmp=

# shellcheck source=herdr-app/mods/showcase/platform/macos/tools.sh
case "$(uname -s)" in Darwin) . "$here/platform/macos/tools.sh" ;; *) . "$here/platform/linux/tools.sh" ;; esac

lower_ext() { printf '%s' "${1##*.}" | tr '[:upper:]' '[:lower:]'; }
# A picture takes its place only when it is finished: what is there is never drawn again.
part() { part=${1%.png}.$$.png; }
place() { if [ -s "$part" ]; then mv "$part" "$1"; else rm -f "$part"; return 1; fi; }
png_size() { LC_ALL=C od -An -tu1 -j16 -N8 "$1" | awk 'NF { print ($1 * 256 + $2) * 65536 + $3 * 256 + $4, ($5 * 256 + $6) * 65536 + $7 * 256 + $8 }'; }

case "$1" in
root)
  dir=$(cd "$2" 2>/dev/null && pwd -P) || exit 1
  top=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || top=
  [ -n "$top" ] && dir=$top
  home=$(cd "$HOME" && pwd -P)
  mode=deep
  # Never walk a whole home folder or disk.
  case "$home/" in "$dir"/*) mode=shallow ;; esac
  too_big "$dir" && mode=shallow
  printf '%s\n%s\n' "$dir" "$mode"
  ;;
scan)
  dir=$2 skip=$4 depth=8
  [ "$3" = shallow ] && depth=1
  shift 4
  kinds=$*
  set --
  for ext in $(echo "$kinds" | tr ',' ' '); do
    [ $# -gt 0 ] && set -- "$@" -o
    set -- "$@" -iname "*.$ext"
  done
  find "$dir" -maxdepth "$depth" \
    \( -type d \( -name node_modules -o -name .git -o -name .venv -o -name venv -o -name site-packages \
       -o -name Pods -o -name DerivedData -o -name .gradle -o -name .next -o -name .cache \
       -o -path '*/build/intermediates' -o -path "$skip" \) -prune \) -o \
    \( -type f -size +0 \( "$@" \) -print0 \) 2>/dev/null |
    facts | sort -rn | awk -v kinds="$kinds" -v limit="$LIMIT" '
      BEGIN { n = split(kinds, list, " "); for (k = 1; k <= n; k++) { m = split(list[k], types, ","); for (i = 1; i <= m; i++) kind[types[i]] = k } }
      { type = tolower($0); sub(/.*\./, "", type); if (kind[type] && seen[kind[type]]++ < limit) print }'
  exit 0
  ;;
facts)
  shift
  printf '%s\0' "$@" | facts
  exit 0
  ;;
thumb)
  mkdir -p "$(dirname "$3")"
  if [ -s "$3" ]; then touch "$3"; exit 0; fi
  part "$3"
  picture "$2" "$part" "$4" || rm -f "$part"
  place "$3"
  ;;
bitmap)
  mkdir -p "$(dirname "$3")"
  bitmap "$2" "$3" "$4" "$5"
  ;;
full)
  mkdir -p "$(dirname "$3")"
  ext=$(lower_ext "$2")
  if [ "$ext" = svg ]; then
    cp "$2" "$3.svg" && echo "$(basename "$3").svg 0 0"
    exit
  fi
  size=$(picture_size "$2") || exit
  w=${size% *} h=${size#* }
  if [ "$w" -eq 0 ] || [ "$h" -eq 0 ]; then echo "not a readable image" >&2; exit 1; fi
  big=0
  if [ "$w" -gt "$MAX_EDGE" ] || [ "$h" -gt "$MAX_EDGE" ]; then big=1; fi
  case "$ext" in png | jpg | jpeg | gif | webp | bmp) native=1 ;; *) native=0 ;; esac
  if [ "$native" = 1 ] && [ "$big" = 0 ]; then
    cp "$2" "$3.$ext" || exit 1
    out=$3.$ext
  elif [ "$big" = 1 ]; then
    out=$3.png
    picture "$2" "$out" "$MAX_EDGE" || exit 1
  else
    out=$3.png
    picture "$2" "$out" || exit 1
  fi
  echo "$(basename "$out") $w $h"
  ;;
look)
  mkdir -p "$(dirname "$3")"
  if [ -s "$3" ]; then
    touch "$3"
  else
    tmp=$(mktemp -d) || exit 1
    trap 'rm -rf "$tmp"' EXIT
    part "$3"
    look "$2" "$part" "$4" "${5:-30}" || rm -f "$part"
    place "$3" || { echo "can't draw this" >&2; exit 1; }
  fi
  size=$(png_size "$3")
  case "$(lower_ext "$2")" in
  mp4 | mov | m4v | webm) seconds=$(video_seconds "$2") ;;
  *) seconds= ;;
  esac
  echo "$size${seconds:+ $seconds}"
  ;;
page)
  mkdir -p "$(dirname "$3")"
  page "$2" "$3" "$4"
  ;;
text)
  tmp=$(mktemp -d) || exit 1
  trap 'rm -rf "$tmp"' EXIT
  state=all
  if [ "$(wc -c <"$2")" -gt "$MAX_TEXT" ]; then
    state='cut'
    head -c "$MAX_TEXT" "$2" | LC_ALL=C sed '$d' >"$tmp/t" # the last line may end inside a character
  else
    cat "$2" >"$tmp/t" || exit 1
  fi
  case "$(head -c 2 "$tmp/t" | LC_ALL=C od -An -tx1 | tr -d ' ')" in
  fffe | feff) from=UTF-16 ;;
  *)
    if [ "$(LC_ALL=C tr -d '\000' <"$tmp/t" | wc -c)" -ne "$(wc -c <"$tmp/t")" ]; then echo "not text" >&2; exit 1; fi
    from=UTF-8
    iconv -f UTF-8 -t UTF-8 "$tmp/t" >/dev/null 2>&1 || from=CP932 # Excel's CSV on Japanese systems
    ;;
  esac
  iconv -f "$from" -t UTF-8 "$tmp/t" >"$tmp/u" 2>/dev/null || { echo "unknown encoding" >&2; exit 1; }
  echo "$state"
  cat "$tmp/u"
  ;;
wave)
  tmp=$(mktemp -d) || exit 1
  trap 'rm -rf "$tmp"' EXIT
  seconds=$(sound_seconds "$2") || seconds=
  # A FLAC that was written into a pipe doesn't say how long it is. The outline has 8000 bytes a second.
  if [ -z "$seconds" ] && sound_outline "$2" "$tmp/w"; then seconds=$(wc -c <"$tmp/w" | awk '$1 { print $1 / 8000 }'); fi
  [ -n "$seconds" ] || { echo "not a readable sound" >&2; exit 1; }
  if [ -s "$4" ]; then
    touch "$4"
  elif [ -n "$4" ]; then
    mkdir -p "$(dirname "$4")"
    if ! sound_copy "$2" "$tmp/copy.wav" || ! mv "$tmp/copy.wav" "$4"; then
      echo "can't decode this sound" >&2
      exit 1
    fi
  fi
  echo "$seconds"
  # 8-bit mono at 8 kHz is plenty for an outline.
  if [ -s "$tmp/w" ] || sound_outline "$2" "$tmp/w"; then
    LC_ALL=C od -An -v -tu1 "$tmp/w" | LC_ALL=C awk -v B="$3" -v N="$(wc -c <"$tmp/w")" '
      { for (i = 1; i <= NF; i++) { v = $i - 128; if (v < 0) v = -v; b = int(k++ * B / N); if (v > p[b]) p[b] = v } }
      END { for (b = 0; b < B; b++) if (p[b] > top) top = p[b]
            for (b = 0; b < B; b++) printf "%d ", top ? p[b] * 100 / top : 0 }'
  fi
  ;;
play)
  can_play
  player "$2" "${3:-0}" "$4" </dev/null >/dev/null 2>&1 &
  echo $!
  ;;
stop)
  if [ -n "$3" ]; then mkdir -p "$(dirname "$3")"; : >"$3"; fi
  # Only ever kill our own player, even if the pid was reused.
  case "$(ps -o command= -p "$2" 2>/dev/null)" in *"$PLAYER"*) kill "$2" ;; esac
  exit 0
  ;;
hush)
  pkill -f "$PLAYER"
  exit 0
  ;;
open) open_file "$2" ;;
reveal) reveal_file "$2" ;;
copy) copy_text "$2" ;;
language) language ;;
inbox)
  if [ -n "$3" ] && [ "$3" != "$(cat "$2.pane" 2>/dev/null)" ]; then printf %s "$3" >"$2.pane"; fi
  [ -e "$2" ] || exit 0
  changed "$2"
  cat "$2"
  ;;
sweep)
  shift
  mkdir -p "$@" && find "$@" -type f -mtime +2 -delete 2>/dev/null
  exit 0
  ;;
*) echo "usage: media.sh root|scan|facts|thumb|bitmap|full|look|page|text|wave|play|stop|hush|open|reveal|copy|language|inbox|sweep" >&2; exit 2 ;;
esac
