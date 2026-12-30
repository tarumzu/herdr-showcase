# Show the pictures that agents look at

*If you like, and for the desktop app only.* Files that an agent saves in the project come up in Showcase without
this. With it, so do pictures that an agent only looks at, such as screenshots it takes to check its own work.

[← Back to the main page](../README.md)

Open the part for your agent. If the file exists already, add the new part to what is there.

- **macOS and Linux:** copy it as it is.
- **Windows:** open Showcase once first. Then replace `sh ~/.config/herdr-app/mods/showcase/on-read.sh` with this,
  with your own name in it:

  ```
  C:/Users/you/.config/herdr-app/data/showcase/bin/showcase-cli.exe on-read
  ```

<details>
<summary><b>Claude Code</b>: <code>~/.claude/settings.json</code></summary>

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Read",
        "hooks": [
          { "type": "command", "command": "sh ~/.config/herdr-app/mods/showcase/on-read.sh" }
        ]
      }
    ]
  }
}
```

</details>

<details>
<summary><b>Codex</b>: <code>~/.codex/hooks.json</code></summary>

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "view_image",
        "hooks": [
          { "type": "command", "command": "sh ~/.config/herdr-app/mods/showcase/on-read.sh" }
        ]
      }
    ]
  }
}
```

Then start Codex, enter `/hooks`, and trust the new hook. Codex skips it until you do.

</details>

<details>
<summary><b>OpenCode</b>: <code>~/.config/opencode/plugins/</code></summary>

```sh
mkdir -p ~/.config/opencode/plugins
ln -s ~/.config/herdr-app/mods/showcase/opencode.js ~/.config/opencode/plugins/showcase.js
```

On Windows, copy the file there instead. Nothing has to be replaced in it.

</details>

<details>
<summary><b>Gemini CLI</b>: <code>~/.gemini/settings.json</code></summary>

```json
{
  "hooks": {
    "AfterTool": [
      {
        "matcher": "read_file",
        "hooks": [
          { "type": "command", "command": "sh ~/.config/herdr-app/mods/showcase/on-read.sh" }
        ]
      }
    ]
  }
}
```

</details>

<details>
<summary><b>Cursor</b>: <code>~/.cursor/hooks.json</code></summary>

```json
{
  "version": 1,
  "hooks": {
    "postToolUse": [
      { "matcher": "Read", "command": "sh ~/.config/herdr-app/mods/showcase/on-read.sh" }
    ]
  }
}
```

</details>

<details>
<summary><b>GitHub Copilot CLI</b>: <code>~/.copilot/hooks/showcase.json</code></summary>

```json
{
  "version": 1,
  "hooks": {
    "postToolUse": [
      {
        "type": "command",
        "matcher": "view",
        "bash": "sh ~/.config/herdr-app/mods/showcase/on-read.sh"
      }
    ]
  }
}
```

On Windows, also write `powershell` in place of `bash`.

</details>

<details>
<summary><b>Any other agent</b>: its instructions file, such as <code>AGENTS.md</code></summary>

```md
To show me a file, run `sh ~/.config/herdr-app/mods/showcase/show.sh <file>...`
```

On Windows: `C:/Users/you/.config/herdr-app/data/showcase/bin/showcase-cli.exe show <file>...`

</details>

Claude Code, Codex 0.180 and OpenCode 1.15 were tried on macOS. The parts for the others follow their
documentation but haven't been tried yet, and none has been tried on Windows.
