# shellcheck shell=sh disable=SC2154
# What media.sh and show.sh need from the system, on Linux: ffmpeg, poppler, librsvg, jq, and
# LibreOffice for Office files. The same names are in ../macos/tools.sh.
PLAYER=$here/platform/linux/player.sh

# The views tell the user what to install, from this line.
need() { command -v "$1" >/dev/null 2>&1 || { echo "needs: $2" >&2; exit 3; }; }

language() { case "${LC_ALL:-${LC_MESSAGES:-$LANG}}" in ja | ja[!a-z]*) echo ja ;; *) echo en ;; esac; }
too_big() {
  case "$1" in / | /home | /mnt | /media | /run | /run/media | /tmp | /var | /usr) return 0 ;; esac
  case "$(dirname "$1")" in /mnt | /media | /media/* | /run/media/*) return 0 ;; esac
  return 1
}
facts() { xargs -0r stat --printf '%Y\t%s\t%n\n' 2>/dev/null; }
changed() { stat -c %Y "$1"; }
turn() { lock=$1; shift; exec flock -w 20 "$lock" "$@"; }
places() {
  need jq jq
  jq -rn --argjson spaces "$1" --argjson status "$2" --arg terminal "$3" '
    [$status.tab, $status.focused_pane] as $at
    | [$spaces.spaces[].tabs[] | .id as $tab | .terminals[] | select($terminal != "" and .terminal == $terminal) | [$tab, .pane]]
    | (first // $at) + $at | join(" ")'
}

magick_any() { if command -v magick >/dev/null 2>&1; then magick "$@"; else convert "$@"; fi; }
picture_size() {
  need ffprobe ffmpeg
  size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x "file:$1" 2>/dev/null | head -n 1 | tr x ' ')
  # Some kinds are beyond ffmpeg, such as moving WebP and many HEIC.
  case "$size" in '' | 0* | *N/A*) size=$(magick_any "${1}[0]" -format '%w %h' info: 2>/dev/null) ;; esac
  echo "${size:-0 0}"
}
picture() {
  if [ "$(lower_ext "$1")" = svg ]; then
    need rsvg-convert librsvg
    rsvg-convert -a -w "${3:-1600}" -h "${3:-1600}" -o "$2" "$1" 2>/dev/null
    return
  fi
  need ffmpeg ffmpeg
  from=$1 to=$2 edge=$3
  set -- -frames:v 1
  [ -z "$edge" ] || set -- "$@" -vf "scale=$edge:$edge:force_original_aspect_ratio=decrease"
  ffmpeg -v error -nostdin -y -i "file:$from" "$@" -c:v png -f image2 -update 1 "file:$to" 2>/dev/null
  [ -s "$to" ] || magick_any "${from}[0]" ${edge:+-resize "${edge}x$edge"} "png:$to" 2>/dev/null
}
bitmap() {
  need ffmpeg ffmpeg
  ffmpeg -v error -nostdin -y -i "file:$1" -frames:v 1 -vf "scale=$3:$4:flags=area" -pix_fmt bgr24 -c:v bmp -f image2 -update 1 "file:$2" 2>/dev/null
}
look() {
  case "$(lower_ext "$1")" in
  svg) picture "$1" "$2" "$3" ;;
  mp4 | mov | m4v | webm)
    need ffmpeg ffmpeg
    for at in 1 0; do # the very first frame is often black
      ffmpeg -v error -nostdin -y -ss "$at" -i "file:$1" -frames:v 1 -c:v png -f image2 -update 1 \
        -vf "scale='min($3,iw)':'min($3,ih)':force_original_aspect_ratio=decrease" "file:$2" 2>/dev/null
      [ ! -s "$2" ] || return 0
    done
    return 1
    ;;
  docx | xlsx | pptx | rtf)
    office=$(command -v soffice || command -v libreoffice) || need soffice LibreOffice
    need pdftoppm poppler-utils
    # A profile of its own: LibreOffice may be open, and two can't share one.
    timeout "$4" "$office" "-env:UserInstallation=file://$tmp/profile" --headless --convert-to pdf --outdir "$tmp" "$1" >/dev/null 2>&1
    set -- "$tmp"/*.pdf "$2" "$3"
    [ -s "$1" ] && pdftoppm -png -singlefile -f 1 -l 1 -scale-to "$3" "$1" "${2%.png}" 2>/dev/null
    ;;
  *) return 1 ;;
  esac
}
video_seconds() { sound_seconds "$1"; }
page() {
  need pdftoppm poppler-utils
  pages=$(pdfinfo "$1" 2>/dev/null | awk '/^Pages:/{print $2}')
  [ "${pages:-0}" -gt 0 ] || { echo "cannot read this PDF" >&2; return 1; }
  n=$3
  [ "$n" -ge 1 ] || n=1
  [ "$n" -le "$pages" ] || n=$pages
  pdftoppm -png -singlefile -cropbox -f "$n" -l "$n" -scale-to 1600 "$1" "${2%.png}" 2>/dev/null || return 1
  echo "$(png_size "$2") $n $pages"
}

sound_seconds() {
  need ffprobe ffmpeg
  ffprobe -v error -show_entries format=duration -of csv=p=0 "file:$1" 2>/dev/null | grep -E '^[0-9]' | head -n 1
}
sound_copy() { ffmpeg -v error -nostdin -y -i "file:$1" -vn -c:a pcm_s16le -f wav "file:$2" 2>/dev/null; }
sound_outline() { ffmpeg -v error -nostdin -y -i "file:$1" -vn -ac 1 -ar 8000 -f u8 "file:$2" 2>/dev/null; }
player() { exec sh "$PLAYER" "$@"; }

open_file() {
  # Without this variable bin/linux/xdg-open passes it on. Some handlers stay until their window closes.
  need xdg-open xdg-utils
  HC_TERMINAL_ID='' setsid xdg-open "$1" >/dev/null 2>&1 &
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 $! 2>/dev/null || { wait $!; return; }
    sleep 0.1
  done
}
reveal_file() {
  uri=file://$(printf %s "$1" | LC_ALL=C od -An -v -tx1 | tr -d '\n' | sed 's/ /%/g; s/%2f/\//g')
  gdbus call --session --dest org.freedesktop.FileManager1 --object-path /org/freedesktop/FileManager1 \
    --method org.freedesktop.FileManager1.ShowItems "['$uri']" '' >/dev/null 2>&1 || open_file "$(dirname "$1")"
}
copy_text() {
  if [ -n "$WAYLAND_DISPLAY" ] && command -v wl-copy >/dev/null 2>&1; then wl-copy -- "$1"
  elif [ -n "$DISPLAY" ] && command -v xclip >/dev/null 2>&1; then printf %s "$1" | xclip -selection clipboard >/dev/null 2>&1
  elif [ -n "$DISPLAY" ] && command -v xsel >/dev/null 2>&1; then printf %s "$1" | xsel --clipboard --input
  else return 1; fi
}
