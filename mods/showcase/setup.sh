#!/bin/sh
# Sets up the agents on this Mac to show files in Showcase, as README.md describes.
#   sh setup.sh            shows what would change, then asks
#   sh setup.sh --remove   takes it out again, also after asking
#   --yes                  doesn't ask, for either
# What is in the files stays. Only agents that are there are set up; run it again after adding one.
MOD="$HOME/.config/herdr-app/mods/showcase"
HOOK='sh ~/.config/herdr-app/mods/showcase/on-read.sh'
# This goes into the shell's files as it is.
# shellcheck disable=SC2016
LINE='[ -n "$HC_TERMINAL_ID" ] && PATH="$HOME/.config/herdr-app/mods/showcase/bin:$PATH"'

remove='' yes=''
for option; do
  case "$option" in
  --remove) remove=1 ;;
  --yes) yes=1 ;;
  *) echo "usage: setup.sh [--remove] [--yes]" >&2; exit 2 ;;
  esac
done
[ -f "$MOD/on-read.sh" ] || { echo "Showcase isn't in $MOD" >&2; exit 1; }
[ -x /usr/bin/jq ] || { echo "this needs /usr/bin/jq, which recent versions of macOS include" >&2; exit 1; }

new=$(mktemp -d) || exit 1
trap 'rm -rf "$new"' EXIT
: >"$new/changes"
trouble=0

there() { [ -d "$1" ] || command -v "$2" >/dev/null 2>&1; }

# change <what> <file>: takes the file's new content, and shows the difference if there is one
change() {
  content=$(mktemp "$new/XXXXXX") # not a counter: in a pipe this is a shell of its own
  cat >"$content"
  old=$2
  [ -e "$2" ] || old=/dev/null
  if cmp -s "$old" "$content"; then
    echo "$1: nothing to do"
    return
  fi
  echo "$1: ~${2#"$HOME"}"
  diff -U 1 "$old" "$content" | sed -e '1,2d' -e '/^@@/d' -e 's/^/    /'
  printf '%s\t%s\n' "$content" "$2" >>"$new/changes"
}

# json <agent> <file> <how to add the hook>
json() {
  if [ -n "$remove" ]; then
    [ -e "$2" ] || return
    set -- "$1" "$2" 'def ours: (.command // .bash // "") | contains("mods/showcase/on-read.sh");
      if .hooks then .hooks |= with_entries(.value |= (if type == "array" then
        map(if .hooks then select(.hooks | all(ours) | not) | .hooks |= map(select(ours | not)) else select(ours | not) end)
        else . end) | select(.value != [])) | if .hooks == {} then del(.hooks) else . end else . end'
  fi
  if [ -s "$2" ]; then cat "$2"; else echo '{}'; fi >"$new/in"
  if [ -z "$remove" ] && grep -q 'mods/showcase/on-read\.sh' "$new/in"; then
    echo "$1: nothing to do"
  elif [ -n "$remove" ] && ! grep -q 'mods/showcase/on-read\.sh' "$new/in"; then
    echo "$1: nothing to do"
  elif /usr/bin/jq --arg hook "$HOOK" "$3" "$new/in" >"$new/out" 2>/dev/null; then
    change "$1" "$2" <"$new/out"
  else
    echo "$1: can't read $2. Please change it by hand; README.md says how." >&2
    trouble=1
  fi
}
# Claude Code, Codex and Gemini CLI: groups of hooks for a tool
group() { json "$1" "$2" ".hooks.$3 += [{matcher: \"$4\", hooks: [{type: \"command\", command: \$hook}]}]"; }

# shell <file> <option>: the line, unless a shell started like that finds our open already
shell() {
  if [ -n "$remove" ]; then
    [ -e "$1" ] && grep -vxF "$LINE" "$1" | change "open" "$1"
  elif [ "$(env -i HOME="$HOME" HC_TERMINAL_ID=setup PATH=/usr/bin:/bin:/usr/sbin:/sbin "$SHELL" "$2" 'command -v open' </dev/null 2>/dev/null | tail -n 1)" = "$MOD/bin/open" ]; then
    echo "open: nothing to do in ~${1#"$HOME"}"
  else
    { [ ! -s "$1" ] || { cat "$1"; [ -z "$(tail -c 1 "$1")" ] || echo; }; echo "$LINE"; } | change "open" "$1"
  fi
}

case "$SHELL" in
*/zsh)
  shell "${ZDOTDIR:-$HOME}/.zshrc" -ic
  shell "${ZDOTDIR:-$HOME}/.zprofile" -lc
  ;;
*/bash)
  shell "$HOME/.bashrc" -ic
  login=$HOME/.bash_profile
  [ -e "$login" ] || [ ! -e "$HOME/.profile" ] || login=$HOME/.profile # bash reads only the first it finds
  shell "$login" -lc
  ;;
*)
  echo "open: not set up for $SHELL. Put $MOD/bin first in PATH where HC_TERMINAL_ID is set." >&2
  trouble=1
  ;;
esac

there "$HOME/.claude" claude && group "Claude Code" "$HOME/.claude/settings.json" PostToolUse Read
there "$HOME/.codex" codex && group "Codex" "$HOME/.codex/hooks.json" PostToolUse view_image
there "$HOME/.gemini" gemini && group "Gemini CLI" "$HOME/.gemini/settings.json" AfterTool read_file
# shellcheck disable=SC2016 # $hook is jq's, here and below
there "$HOME/.cursor" cursor-agent && json "Cursor" "$HOME/.cursor/hooks.json" \
  '.version //= 1 | .hooks.postToolUse += [{matcher: "Read", command: $hook}]'
# shellcheck disable=SC2016
there "$HOME/.copilot" copilot && json "GitHub Copilot CLI" "$HOME/.copilot/hooks/showcase.json" \
  '.version //= 1 | .hooks.postToolUse += [{type: "command", matcher: "view", bash: $hook}]'

plugin=$HOME/.config/opencode/plugins/showcase.js link=''
if there "$HOME/.config/opencode" opencode; then
  if [ -n "$remove" ] && [ -L "$plugin" ]; then
    link=remove
    echo "OpenCode: ~${plugin#"$HOME"} goes away"
  elif [ -z "$remove" ] && [ ! -e "$plugin" ]; then
    link=add
    echo "OpenCode: ~${plugin#"$HOME"} becomes a link to opencode.js in the mod"
  else
    echo "OpenCode: nothing to do"
  fi
fi

if [ ! -s "$new/changes" ] && [ -z "$link" ]; then exit "$trouble"; fi
if [ -z "$yes" ]; then
  [ -t 0 ] || { echo "Nothing was changed. Add --yes to change it."; exit "$trouble"; }
  printf 'Change this? [y/N] '
  read -r answer
  case "$answer" in y | Y | yes) ;; *) echo "Nothing was changed."; exit "$trouble" ;; esac
fi

# Writing into the file, not over it, keeps its permissions, and a link to a folder of dotfiles.
backup=$HOME/.config/herdr-app/data/showcase/before-setup/$(date +%Y%m%d-%H%M%S)-$$
while IFS="$(printf '\t')" read -r from to; do
  mkdir -p "$(dirname "$to")"
  if [ -e "$to" ]; then
    mkdir -p "$backup"
    if ! cp "$to" "$backup/$(printf %s "${to#"$HOME/"}" | tr / _)"; then
      echo "couldn't keep a copy of $to, so it stays as it is" >&2
      trouble=1
      continue
    fi
  fi
  cat "$from" >"$to" || trouble=1
done <"$new/changes"
[ ! -d "$backup" ] || echo "The files as they were are in ~${backup#"$HOME"}"
case "$link" in
add) mkdir -p "$(dirname "$plugin")" && ln -sf "$MOD/opencode.js" "$plugin" || trouble=1 ;;
remove) rm "$plugin" || trouble=1 ;;
esac
echo "Done. Start your agents in a new terminal."
if [ -z "$remove" ] && grep -q '/\.codex/' "$new/changes"; then
  echo "In Codex, enter /hooks and trust the new hook, or it is skipped."
fi
exit "$trouble"
