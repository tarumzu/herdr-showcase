# Showcase

See and hear what your agents make, right beside the terminal. Showcase is a mod for the
[Herdr](https://herdr.dev) desktop app: it lists the pictures, sounds, videos and documents in the
focused terminal's project, newest first, and previews the one that was just made.

![Files are made in a terminal, and Showcase beside it moves to each one: a picture, a sound that plays, and a PDF whose pages turn](screenshots/demo.webp)

*Small scripts stand in for an agent here. The timing is real.*

- **Pictures:** png, jpg, gif, webp, svg, bmp, tiff, heic, avif. Click for actual size.
- **Sounds:** mp3, wav, m4a, aac, aiff, flac, caf, ogg, opus, with a waveform to click through.
- **Videos:** mp4, mov, m4v, webm, as a still. Click to play in your default app.
- **Documents:** PDF page by page; Markdown, text, CSV and TSV as text you can select; a picture of
  the page for HTML, and of the start of Word, Excel, PowerPoint and RTF files.

| Sound | Video | PDF |
|---|---|---|
| ![The sound player, with a waveform and a pause button](screenshots/sound.png) | ![A still from a video with a play button on it](screenshots/video.png) | ![The second of three pages of a PDF](screenshots/pdf.png) |

It moves to new files as they appear, but never cuts off a sound that is playing. Source code and
settings files aren't listed, because every edit would come up as the newest file.

The interface is in Japanese if that is the first of your preferred languages in macOS, and in English
otherwise.

## Install

Showcase needs macOS. It was made and tested with Herdr 0.1.21 on macOS 27.3.

```sh
git clone https://github.com/tarumzu/herdr-showcase.git
cp -R herdr-showcase/mods/showcase ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/showcase
```

Or ask an agent in Herdr: *Add the mod at github.com/tarumzu/herdr-showcase to my Herdr.*

To remove it, run `sh ~/.config/herdr-app/mods/showcase/setup.sh --remove` if you set up your agents,
then delete `~/.config/herdr-app/mods/showcase` and `~/.config/herdr-app/data/showcase`.

## Use

Press `Cmd+Shift+P`, type `showcase`, and choose one:

- **Showcase: Open beside** opens it beside the terminal, to stay there.
- **Showcase: Open in a dialog** opens it over the window. `Esc` closes it.

While **Latest** is on, the preview moves to each new file. Choosing a file yourself turns it off.

| Key | |
|---|---|
| `↑` `↓` or `k` `j` | Previous or next file |
| `Space` | Play or pause a sound, open a video, or switch a picture between fitted and actual size |
| `←` `→` | Back or forward 5 seconds in a sound, or one page in a PDF |

You can drop a file from Finder on Showcase to see it, and drag one from the list into a terminal.

## Set up your agents

Files that an agent saves in the project need no setup. For files that an agent opens with `open`,
and pictures that it looks at, run this once:

```sh
sh ~/.config/herdr-app/mods/showcase/setup.sh
```

It finds your agents, shows what it would change, and asks first. Showcase then opens by itself for
both. Start your agents in a new terminal afterwards, and run it again when you add an agent.
`--remove` undoes it.

Two agents need something more from you:

- **Codex:** enter `/hooks` and trust the new hook, or Codex skips it. Its sandbox also blocks `open`,
  so allow that when Codex asks.
- **Any agent that isn't listed below:** add this to its instructions file, such as `AGENTS.md`:

  ```md
  To show me a file, run `sh ~/.config/herdr-app/mods/showcase/show.sh <file>...`
  ```

What you type yourself still goes to the real `open`, and so do links, folders, web pages and calls
with options such as `open -a`. The pictures include the screenshots that agents take to check their
own work.

This was tried with Claude Code, Codex 0.180 and OpenCode 1.15. The parts for Gemini CLI, Cursor and
Copilot CLI follow their documentation but haven't been tried yet.

### By hand

This is what the command does. For `open`, with any agent, it adds this line to `~/.zshrc` and
`~/.zprofile`, or to `~/.bashrc` and `~/.bash_profile`:

```sh
[ -n "$HC_TERMINAL_ID" ] && PATH="$HOME/.config/herdr-app/mods/showcase/bin:$PATH"
```

For pictures, it adds a hook to each agent. That needs `/usr/bin/jq`, which recent versions of macOS
include.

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

</details>

<details>
<summary><b>OpenCode</b>: <code>~/.config/opencode/plugins/</code></summary>

```sh
mkdir -p ~/.config/opencode/plugins
ln -s ~/.config/herdr-app/mods/showcase/opencode.js ~/.config/opencode/plugins/showcase.js
```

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

</details>

## What it touches

Showcase doesn't use the network. It runs programs that come with macOS (such as `sips`, `qlmanage`,
`afconvert` and `osascript`), `git` to find the project's folder, and `herdr-app`. It reads the files
it lists, plus any you or an agent open in it, and keeps copies for display in
`~/.config/herdr-app/data/showcase`. Copies older than two days are deleted the next time it opens.

## Limits

- Folders on another machine aren't supported.
- It lists the newest 30 files of each kind, up to eight folders deep, and skips folders such as
  `node_modules`. In a home folder or at the top of a disk it only looks at the folder itself.
- Text is shown up to 64 KB.
- Cmd+click on a file path in a terminal opens it in Showcase only in a layout of your own (one
  you duplicated), not in the one that ships with Herdr.

[RECIPE.md](RECIPE.md) describes the mod closely enough for an agent to build its own version.

## License

[MIT](LICENSE)
