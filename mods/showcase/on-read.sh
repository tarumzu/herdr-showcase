#!/bin/sh
# A Claude Code hook (PostToolUse, matcher "Read", async): a picture that Claude reads in a Herdr
# terminal is shown in Showcase too, as it is in the conversation. In ~/.claude/settings.json:
#   {"matcher": "Read", "hooks": [{"type": "command", "async": true,
#     "command": "sh ~/.config/herdr-app/mods/showcase/on-read.sh"}]}
# Pictures that subagents read stay out, and so does what Read returns as text (svg, code).
[ -n "$HC_TERMINAL_ID" ] || exit 0
file=$(/usr/bin/jq -r 'select(.tool_name == "Read" and (.agent_id // "") == "") | .tool_input.file_path // empty') || exit 0
case "$(printf %s "${file##*.}" | tr '[:upper:]' '[:lower:]')" in
png | jpg | jpeg | gif | webp) ;;
*) exit 0 ;;
esac
[ -f "$file" ] || exit 0

# Pictures read at the same moment take turns: the first opens the pane, and each is picked up
# before the next one replaces it.
here=$(cd "$(dirname "$0")" && pwd)
exec /usr/bin/lockf -k -t 20 "${TMPDIR:-/tmp}/showcase-read.lock" \
  sh -c 'sh "$1" "$2" && sleep 1' - "$here/show.sh" "$file" >/dev/null 2>&1
