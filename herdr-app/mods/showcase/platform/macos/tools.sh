# shellcheck shell=sh disable=SC2154
# What media.sh and show.sh need from the system, with what ships with macOS. The same names are in
# ../linux/tools.sh.
PLAYER=$here/platform/macos/player.js

language() { case "$(defaults read -g AppleLanguages 2>/dev/null | tr -d ' \n"(')" in ja | ja[!a-z]*) echo ja ;; *) echo en ;; esac; }
too_big() {
  case "$1" in / | /Volumes | /Users | /private | /tmp | /private/tmp) return 0 ;; esac
  [ "$(dirname "$1")" = /Volumes ]
}
facts() { xargs -0 stat -f '%m%t%z%t%N' 2>/dev/null; }
changed() { stat -f %m "$1"; }
turn() { lock=$1; shift; exec /usr/bin/lockf -k -t 20 "$lock" "$@"; }
places() {
  osascript -l JavaScript - "$@" 2>/dev/null <<'JS'
function run([spaces, status, terminal]) {
  const shown = JSON.parse(status), at = [shown.tab, shown.focused_pane];
  for (const space of JSON.parse(spaces).spaces) for (const tab of space.tabs) for (const t of tab.terminals)
    if (terminal && t.terminal === terminal) return [tab.id, t.pane, ...at].join(" ");
  return [...at, ...at].join(" ");
}
JS
}

picture_size() { sips -g pixelWidth -g pixelHeight "$1" 2>/dev/null | awk '/pixelWidth/{w=$2} /pixelHeight/{h=$2} END{print w+0, h+0}'; }
picture() { if [ -n "$3" ]; then sips -s format png -Z "$3" "$1" --out "$2"; else sips -s format png "$1" --out "$2"; fi >/dev/null 2>&1; }
bitmap() { sips -s format bmp -z "$4" "$3" "$1" --out "$2" >/dev/null 2>&1; }
look() {
  # Quick Look never ends for a file it has no picture for, such as a zip.
  qlmanage -t -s "$3" -o "$tmp" "$1" >/dev/null 2>&1 &
  left=$(($4 * 10))
  while kill -0 $! 2>/dev/null; do
    [ "$left" -gt 0 ] || { kill $!; break; }
    left=$((left - 1))
    sleep 0.1
  done
  wait $! 2>/dev/null
  mv "$tmp"/*.png "$2" 2>/dev/null
}
video_seconds() { avmediainfo "$1" 2>/dev/null | awk '/^Duration:/{print $2; exit}'; }
page() { osascript -l JavaScript "$here/platform/macos/page.js" "$@"; }

sound_seconds() { afinfo "$1" 2>/dev/null | awk '/estimated duration/{print $3; exit}'; }
sound_copy() { afconvert -f WAVE -d LEI16 "$1" "$2" >/dev/null 2>&1; }
sound_outline() { # afconvert's WAVE header is 4096 bytes
  afconvert -f WAVE -d UI8@8000 -c 1 "$1" "$2.wav" >/dev/null 2>&1 && tail -c +4097 "$2.wav" >"$2"
}
can_play() { :; }
player() { exec osascript -l JavaScript "$PLAYER" "$@"; }

open_file() { /usr/bin/open "$1"; }
reveal_file() { /usr/bin/open -R "$1"; }
copy_text() { printf %s "$1" | LC_ALL=en_US.UTF-8 pbcopy; }
