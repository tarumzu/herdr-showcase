#!/bin/sh
# Starts showcase.ts with the first Node.js that runs TypeScript. Herdr's PATH may lack it, and a version
# manager's shim may refuse to run in a folder that asks for another version.
here=$(cd "$(dirname "$0")" && pwd)
for node in node /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.volta/bin/node \
  "$HOME"/.local/share/mise/installs/node/*/bin/node "$HOME"/.asdf/installs/nodejs/*/bin/node \
  "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
  if "$node" -e 'process.exit(process.features.typescript ? 0 : 1)' 2>/dev/null; then
    exec "$node" "$here/showcase.ts" "$@"
  fi
done
echo "Showcase needs Node.js 22.18 or newer: https://nodejs.org" >&2
if [ "$1" = view ]; then read -r _; fi # keep the pane, or nobody sees why
exit 1
