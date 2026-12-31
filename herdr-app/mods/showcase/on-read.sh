#!/bin/sh
# For the hooks of coding agents: a picture that an agent looks at in a Herdr terminal is shown in
# Showcase too. It takes the JSON that a hook gets after a tool has run; README.md has the setup for
# each agent. It prints nothing and doesn't keep the agent waiting. Any other agent can give it a
# path: sh on-read.sh <picture>
# Left out: what is read as text (svg, code), and pictures read by subagents that say they are one.
[ -n "$HC_TERMINAL_ID" ] || exit 0
file=$1
# The tools are Read (Claude Code, Cursor, opencode.js), view_image (Codex), read_file (Antigravity
# CLI, Gemini CLI) and view (Copilot CLI), which has its arguments as text in some versions.
# Antigravity CLI has the name and the arguments in toolCall.
PATH=/usr/bin:$PATH # an agent may have a jq of its own
[ $# -gt 0 ] || file=$(jq -r '
  select((.agent_id // "") == "" and (.rootConversationId // .conversationId) == .conversationId)
  | select((.tool_name // .toolName // .toolCall.name) | IN("Read", "view_image", "read_file", "view"))
  | .cwd as $cwd
  | (.tool_input // .toolArgs // .toolCall.args) | if type == "string" then fromjson else . end
  | (.file_path // .filePath // .path // .Path // empty)
  | if startswith("/") then . else "\($cwd // ".")/\(.)" end' 2>/dev/null) || exit 0
case "$(printf %s "${file##*.}" | tr '[:upper:]' '[:lower:]')" in
png | jpg | jpeg | gif | webp) ;;
*) exit 0 ;;
esac
[ -f "$file" ] || exit 0
sh "$(dirname "$0")/show.sh" "$file" </dev/null >/dev/null 2>&1 &
