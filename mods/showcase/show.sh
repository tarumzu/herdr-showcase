#!/bin/sh
# Shows files in Showcase, beside the terminal this runs in. For agents, in a Herdr terminal:
#   sh ~/.config/herdr-app/mods/showcase/show.sh <file>...
# The first file is the one previewed. It opens a pane if the tab has none, and leaves the
# keyboard and the shown tab alone. See inboxLoop in main.js for the other end.
here=$(cd "$(dirname "$0")" && pwd)
HERDR_APP_HOME=$(cd "$here/../.." && pwd)
export HERDR_APP_HOME
[ $# -gt 0 ] || { echo "usage: show.sh <file>..." >&2; exit 2; }

files=
for file; do
  [ -f "$file" ] || { echo "no such file: $file" >&2; exit 1; }
  files="$files$(cd "$(dirname "$file")" && pwd)/$(basename "$file")
"
done

if ! spaces=$(herdr-app ls) || ! status=$(herdr-app status); then
  echo "can't reach Herdr: it isn't running, or this runs in a sandbox that needs your permission to leave" >&2
  exit 1
fi

# One at a time, whichever way it was called, or two at the same moment would open two panes.
if [ -z "$SHOWCASE_TURN" ]; then
  mkdir -p "$HERDR_APP_HOME/data/showcase/open"
  SHOWCASE_TURN=1 exec /usr/bin/lockf -k -t 20 "$HERDR_APP_HOME/data/showcase/turn" sh "$here/show.sh" "$@"
fi

# This terminal's tab and pane (or what is on screen, for a terminal without a pane), then what is on screen.
places=$(osascript -l JavaScript - "$spaces" "$status" "$HC_TERMINAL_ID" 2>/dev/null <<'JS'
function run([spaces, status, terminal]) {
  const shown = JSON.parse(status), at = [shown.tab, shown.focused_pane];
  for (const space of JSON.parse(spaces).spaces) for (const tab of space.tabs) for (const t of tab.terminals)
    if (terminal && t.terminal === terminal) return [tab.id, t.pane, ...at].join(" ");
  return [...at, ...at].join(" ");
}
JS
)
read -r tab pane shown focus <<EOF
$places
EOF
[ -n "$pane" ] || { echo "no Herdr tab to show it in" >&2; exit 1; }

box=$HERDR_APP_HOME/data/showcase/open/$(printf %s "$tab" | LC_ALL=C tr -c 'A-Za-z0-9_-' _)
open=
# Resizing by nothing changes nothing, but says whether the pane still exists, also in a hidden tab.
if [ -s "$box.pane" ] && ! herdr-app do pane.resize "{\"pane\":\"$(cat "$box.pane")\",\"direction\":\"left\",\"px\":0}" 2>&1 | grep -q "no pane"; then
  open=1
elif [ "$tab" = "$shown" ] && herdr-app do showcase.wake >/dev/null 2>&1; then # a layout's own copy, or the dialog
  open=1
fi
# What was given a moment ago stays until Showcase has seen it.
[ ! -e "$box" ] || [ $(($(date +%s) - $(stat -f %m "$box"))) -gt 1 ] || sleep 1
printf %s "$files" >"$box"
if [ -z "$open" ]; then
  if ! answer=$(herdr-app do pane.split "{\"direction\":\"right\",\"pane\":\"$pane\",\"mod\":\"showcase\",\"props\":{\"from\":\"$pane\"}}" 2>&1); then
    echo "$answer" >&2
    exit 1
  fi
  printf %s "$answer" | sed -n 's/.*"pane": *"\([^"]*\)".*/\1/p' >"$box.pane"
  [ "$tab" = "$shown" ] && herdr-app do pane.focus "{\"pane\":\"$focus\"}" >/dev/null 2>&1
fi
printf 'shown in Showcase:\n%s' "$files"
