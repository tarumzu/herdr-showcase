# shellcheck shell=sh disable=SC2154
# What media.sh and show.sh need from the system, on Linux: ffmpeg, poppler, librsvg, jq, and
# LibreOffice for Office files. The same names are in ../macos/tools.sh.
PLAYER=$here/platform/linux/player.sh

# The views tell the user what to install, from this line.
need() { command -v "$1" >/dev/null 2>&1 || { echo "needs: $2" >&2; exit 3; }; }

language() { case "${LC_ALL:-${LC_MESSAGES:-$LANG}}" in ja | ja[!a-z]*) echo ja ;; *) echo en ;; esac; }
too_big() {
  case "$1" in
  /mnt/*/* | /media/*/*/* | /run/media/*/*/*) return 1 ;; # a folder on a drive
  / | /home | /mnt | /mnt/* | /media | /media/* | /run | /run/media | /run/media/* | /tmp | /var | /usr) return 0 ;;
  esac
  return 1
}
facts() { xargs -0r stat -L --printf '%Y\t%s\t%n\n' 2>/dev/null; }
changed() { stat -c %Y "$1"; }
turn() { lock=$1; shift; exec flock -w 20 "$lock" "$@"; }
places() {
  need jq jq
  jq -rn --argjson spaces "$1" --argjson status "$2" --arg terminal "$3" '
    [$status.tab, $status.focused_pane] as $at
    | [$spaces.spaces[].tabs[] | .id as $tab | .terminals[] | select($terminal != "" and .terminal == $terminal) | [$tab, .pane]]
    | (first // $at) + $at | join(" ")'
}

# Moving WebP and many HEIC are beyond ffmpeg, or it takes one tile of a HEIC for all of it. The type
# goes in front of the name, or ImageMagick would go by what is in the file.
magick_reads() { case "$(lower_ext "$1")" in webp | heic | avif) command -v magick || command -v convert ;; *) return 1 ;; esac >/dev/null 2>&1; }
magick_any() {
  from="$(lower_ext "$1"):$1[0]"
  shift
  if command -v magick >/dev/null 2>&1; then magick "$from" "$@"; else convert "$from" "$@"; fi 2>/dev/null
}
# ffmpeg takes a name with %d in it for a numbered series, so such a picture gets another name.
plain() {
  case "$1" in *%*) ;; *) name=$1; return ;; esac
  [ -n "$tmp" ] || { tmp=$(mktemp -d) && trap 'rm -rf "$tmp"' EXIT; }
  name=$tmp/picture.${1##*.}
  ln -sf "$1" "$name"
}
picture_size() {
  need ffprobe ffmpeg
  plain "$1"
  size=
  case "$(lower_ext "$1")" in heic | avif) ! magick_reads "$1" || size=$(magick_any "$name" -format '%w %h' info:) ;; esac
  # A photo that was taken upright is often stored lying on its side, with a note to turn it.
  [ -n "$size" ] || size=$(ffprobe -v error -select_streams v -read_intervals '%+#1' -of default=nw=1 \
    -show_entries stream=width,height:stream_side_data=rotation:frame_side_data=rotation "file:$name" 2>/dev/null |
    awk -F= -v type="$(lower_ext "$1")" '
      $1 == "width" && !n++ { w = $2 + 0 } $1 == "height" && !h { h = $2 + 0 } $1 == "rotation" { turned = 1; r = $2 % 180 }
      END { if (type == "heic" && n > 1) w = 0; if (r) print h + 0, w + 0, 1; else print w + 0, h + 0, turned + 0 }')
  case "$size" in
  '' | 0* | *' 0 '?)
    if magick_reads "$1"; then size=$(magick_any "$name" -format '%w %h' info:)
    else case "$(lower_ext "$1")" in webp | heic | avif) need magick ImageMagick ;; esac; fi
    ;;
  esac
  echo "${size:-0 0 0}"
}
picture() {
  if [ "$(lower_ext "$1")" = svg ]; then
    need rsvg-convert librsvg
    rsvg-convert -a -w "${3:-1600}" -h "${3:-1600}" -o "$2" "$1" 2>/dev/null
    return
  fi
  need ffmpeg ffmpeg
  plain "$1"
  to=$2 edge=$3
  case "$(lower_ext "$1")" in heic | avif) if magick_reads "$1" && magick_any "$name" ${edge:+-resize "${edge}x$edge"} "png:$to"; then return; fi ;; esac
  set -- "$1" -frames:v 1
  [ -z "$edge" ] || set -- "$@" -vf "scale=$edge:$edge:force_original_aspect_ratio=decrease"
  original=$1
  shift
  ffmpeg -v error -nostdin -y -i "file:$name" "$@" -c:v png -f image2 -update 1 "file:$to" 2>/dev/null || rm -f "$to"
  [ -s "$to" ] || { magick_reads "$original" && magick_any "$name" ${edge:+-resize "${edge}x$edge"} "png:$to"; }
}
bitmap() {
  need ffmpeg ffmpeg
  plain "$1"
  ffmpeg -v error -nostdin -y -i "file:$name" -frames:v 1 -vf "scale=$3:$4:flags=area" -pix_fmt bgr24 -c:v bmp -f image2 -update 1 "file:$2" 2>/dev/null
  [ -s "$2" ] || { magick_reads "$1" && magick_any "$name" -resize "$3x$4!" -background white -alpha remove -alpha off -type TrueColor "bmp3:$2"; }
}

# LibreOffice would fetch pictures that a document only links to. Showcase stays off the network: they
# are blocked, and whatever tries all the same is sent to a port where nothing listens.
offline() {
  mkdir -p "$1/user"
  cat >"$1/user/registrymodifications.xcu" <<'XCU'
<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetProxyType" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetNoProxy" oor:op="fuse"><value></value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPProxyName" oor:op="fuse"><value>127.0.0.1</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPProxyPort" oor:op="fuse"><value>9</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPSProxyName" oor:op="fuse"><value>127.0.0.1</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPSProxyPort" oor:op="fuse"><value>9</value></prop></item>
</oor:items>
XCU
}
first_page() { need pdftoppm poppler-utils; pdftoppm -png -singlefile -f 1 -l 1 -scale-to "$3" "$1" "${2%.png}" 2>/dev/null; }
look() {
  case "$(lower_ext "$1")" in
  svg) picture "$1" "$2" "$3" ;;
  pdf) first_page "$1" "$2" "$3" ;;
  mp4 | mov | m4v | webm)
    need ffmpeg ffmpeg
    for at in 1 0; do # the very first frame is often black
      ffmpeg -v error -nostdin -y -ss "$at" -i "file:$1" -frames:v 1 -c:v png -f image2 -update 1 \
        -vf "scale='min($3,iw)':'min($3,ih)':force_original_aspect_ratio=decrease" "file:$2" 2>/dev/null || rm -f "$2"
      [ ! -s "$2" ] || return 0
    done
    return 1
    ;;
  docx | xlsx | pptx | rtf)
    office=$(command -v soffice || command -v libreoffice) || need soffice LibreOffice
    need pdftoppm poppler-utils
    # A profile of its own: LibreOffice may be open, and two can't share one.
    offline "$tmp/profile"
    timeout "$4" "$office" "-env:UserInstallation=file://$tmp/profile" --headless --convert-to pdf --outdir "$tmp" "$1" >/dev/null 2>&1
    set -- "$tmp"/*.pdf "$2" "$3"
    [ -s "$1" ] && first_page "$@"
    ;;
  *) return 1 ;;
  esac
}
video_facts() {
  ffprobe -v error -select_streams v:0 -show_entries format=duration:stream=width,height -of default=nw=1 "file:$1" 2>/dev/null |
    awk -F= '{ v[$1] = $2 } END { if (v["duration"] + 0) print v["duration"], v["width"] + 0, v["height"] + 0 }'
}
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
can_play() { need ffplay ffplay; }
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
  if [ -n "$WAYLAND_DISPLAY" ] && command -v wl-copy >/dev/null 2>&1; then wl-copy -- "$1" >/dev/null 2>&1 # what stays behind would keep these open
  elif [ -n "$DISPLAY" ] && command -v xclip >/dev/null 2>&1; then printf %s "$1" | xclip -selection clipboard >/dev/null 2>&1
  elif [ -n "$DISPLAY" ] && command -v xsel >/dev/null 2>&1; then printf %s "$1" | xsel --clipboard --input >/dev/null 2>&1
  else return 1; fi
}
