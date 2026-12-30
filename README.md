# Showcase

See and hear what your agents make, right beside the terminal. Showcase lists the pictures, sounds,
videos, documents and app packages in the focused terminal's project, newest first, and previews the
one that was just made. It comes in two forms: a mod for the [Herdr](https://herdr.dev) desktop app,
and a plugin for Herdr's TUI.

![Files are made in a terminal, and Showcase beside it moves to each one: a picture, a sound that plays, and a PDF whose pages turn](screenshots/demo.webp)

*Small scripts stand in for an agent here. The timing is real.*

- **Pictures:** png, jpg, gif, webp, svg, bmp, tiff, heic, avif. Click for actual size.
- **Sounds:** mp3, wav, m4a, aac, aiff, flac, caf, ogg, opus, with a waveform to click through.
- **Videos:** mp4, mov, m4v, webm, as a still. Click to play in your default app.
- **Documents:** PDF page by page; Markdown, text, CSV and TSV as text you can select; a picture of
  the page for HTML (its source on Linux and Windows), and of the start of Word, Excel, PowerPoint and RTF files.
- **Packages:** apk, aab, ipa, zip and dmg, with the size, the time, and buttons for the path and
  the folder. What is inside isn't shown.

| Sound | Video | PDF |
|---|---|---|
| ![The sound player, with a waveform and a pause button](screenshots/sound.png) | ![A still from a video with a play button on it](screenshots/video.png) | ![The second of three pages of a PDF](screenshots/pdf.png) |

It moves to new files as they appear, but never cuts off a sound that is playing. Source code and
settings files aren't listed, because every edit would come up as the newest file.

The interface is in Japanese if that is the first of your preferred languages in macOS or Windows, or the
language of your locale on Linux, and in English otherwise.

## What it needs

**macOS:** nothing else for the desktop app. The TUI version needs Node.js 20 or newer.

**Linux:** a few programs that do what macOS has built in. On Debian and Ubuntu:

```sh
sudo apt install ffmpeg jq poppler-utils librsvg2-bin
```

| Program | For |
|---|---|
| `ffmpeg` | Pictures, sounds and videos |
| `poppler-utils` | PDF |
| `librsvg2-bin` | Thumbnails of SVG files |
| `jq` | Files that agents open or look at |
| LibreOffice, if you want it | Word, Excel, PowerPoint and RTF |
| ImageMagick, if you want it | Pictures that `ffmpeg` can't read, such as some HEIC and moving WebP files |
| `wl-clipboard` or `xclip`, if you want it | Copying a path in the TUI version |

Without one of them the rest still works, and the preview says what is missing. The TUI version needs
Node.js 20 or newer here too.

**Windows 10 or 11:** nothing else for the desktop app, and Node.js 20 or newer for the TUI version. When you
first open Showcase, it takes a few seconds to make a small program from
[its source](herdr-app/mods/showcase/platform/windows/showcase.cs), with the compiler that is part of Windows. Some
files need more:

| Program | For |
|---|---|
| HEVC Video Extensions, from Microsoft Store | HEIC pictures |
| AV1 Video Extension, from Microsoft Store | AVIF pictures |
| LibreOffice | Word, Excel, PowerPoint and RTF |

## In the desktop app

### Install

```sh
git clone https://github.com/tarumzu/herdr-showcase.git
cp -R herdr-showcase/herdr-app/mods/showcase ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/showcase
```

On Windows, in PowerShell:

```powershell
git clone https://github.com/tarumzu/herdr-showcase.git
Copy-Item -Recurse herdr-showcase\herdr-app\mods\showcase "$HOME\.config\herdr-app\mods\showcase"
herdr-app check "$HOME\.config\herdr-app\mods\showcase"
```

Or ask an agent in Herdr: *Add the mod in github.com/tarumzu/herdr-showcase/tree/main/herdr-app to my Herdr.*

To remove it, delete `~/.config/herdr-app/mods/showcase` and `~/.config/herdr-app/data/showcase`,
and undo what you did under [Set up your agents](#set-up-your-agents).

### Use

Press `Cmd+Shift+P`, or `Ctrl+Shift+P` on Linux and Windows, type `showcase`, and choose one:

- **Showcase: Open beside** opens it beside the terminal, to stay there.
- **Showcase: Open in a dialog** opens it over the window. `Esc` closes it.

While **Latest** is on, the preview moves to each new file. Choosing a file yourself turns it off.

| Key | |
|---|---|
| `↑` `↓` or `k` `j` | Previous or next file |
| `Space` | Play or pause a sound, open a video, or switch a picture between fitted and actual size |
| `←` `→` | Back or forward 5 seconds in a sound, or one page in a PDF |

You can drop a file on Showcase to see it, and drag one from the list into a terminal.

## In the TUI

![Herdr's TUI with Showcase beside a terminal: a picture, its size and age, and the list of files](screenshots/tui.png)

This needs Herdr 0.9.5 or newer, and Node.js 20 or newer.

```sh
herdr plugin install tarumzu/herdr-showcase
```

To open it with a key, add this to Herdr's `config.toml` (`~/.config/herdr/config.toml` on macOS and Linux) and
run `herdr server reload-config`. On Windows the command is `tarumzu.showcase.open-windows`.

```toml
[[keys.command]]
key = "prefix+a"
type = "plugin_action"
command = "tarumzu.showcase.open"
description = "Showcase"
```

Without a key, `herdr plugin action invoke` with that command does the same. Click the pane, or
move to it, to use these:

| Key | |
|---|---|
| `↑` `↓` or `k` `j` | Previous or next file |
| `Space` | Play or pause a sound, or open a video |
| `←` `→` | Back or forward 5 seconds in a sound, or one page in a PDF |
| `PgUp` `PgDn` | Scroll a text |
| `o` `r` `c` | Open the file, show it in its folder, or copy its path |
| `f` `l` | Show one kind of file, or turn **Latest** on or off |
| `b` | Draw pictures with blocks, for a terminal that leaves them empty |
| `q` | Close |

The mouse works too: click a file, a page arrow or the waveform. Pictures are sharp in terminals with
the Kitty graphics protocol, such as Ghostty and kitty. Others get blocks of color.

The TUI version shows what is saved in the project. The steps under
[Set up your agents](#set-up-your-agents) are for the desktop app only.

To remove it, run `herdr plugin uninstall tarumzu.showcase`, and take the key out of `config.toml`.

## Set up your agents

*For the desktop app.* Files that an agent saves in the project need no setup. These two steps are for the rest: files that
an agent opens, and pictures that it looks at. Showcase opens by itself for both.

### 1. When an agent runs `open` or `xdg-open`

This step is for macOS and Linux. Windows has no such command.

Do this once, for every agent. Then start your agents in a new terminal. On macOS it adds a line to
`~/.zshrc` and `~/.zprofile`; with bash, use `~/.bashrc` and `~/.bash_profile`.

```sh
for f in ~/.zshrc ~/.zprofile; do
  echo '[ -n "$HC_TERMINAL_ID" ] && PATH="$HOME/.config/herdr-app/mods/showcase/bin:$PATH"' >> $f
done
```

On Linux this is about `xdg-open`, and the folder is `bin/linux`:

```sh
for f in ~/.bashrc ~/.profile; do # or ~/.bash_profile if you have it; with zsh, ~/.zshrc and ~/.zprofile
  echo '[ -n "$HC_TERMINAL_ID" ] && PATH="$HOME/.config/herdr-app/mods/showcase/bin/linux:$PATH"' >> $f
done
```

What you type yourself still goes to the real `open` or `xdg-open`, and so do links, folders, web pages,
zip and dmg files, and calls with options such as `open -a`.

**Codex** also needs your permission: its sandbox blocks this, so allow it when Codex asks.

### 2. When an agent looks at a picture

Each agent has its own place for this. If the file exists already, add the new part to what is there.

On Windows, open Showcase once first. Then use this in place of `sh ~/.config/herdr-app/mods/showcase/on-read.sh`
in the parts below, with your own name in it:

```
C:/Users/you/.config/herdr-app/data/showcase/bin/showcase.exe on-read
```

<details open>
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

On Windows, copy the file there instead.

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

On Windows the key is `powershell` instead of `bash`.

</details>

<details>
<summary><b>Any other agent</b>: its instructions file, such as <code>AGENTS.md</code></summary>

```md
To show me a file, run `sh ~/.config/herdr-app/mods/showcase/show.sh <file>...`
```

On Windows it is `C:/Users/you/.config/herdr-app/data/showcase/bin/showcase.exe show <file>...`.

</details>

This includes the screenshots that agents take to check their own work. On macOS and Linux it needs `jq`, which
recent versions of macOS include.

Both steps were tried on macOS with Claude Code, Codex 0.180 and OpenCode 1.15. The parts for Gemini CLI,
Cursor and Copilot CLI follow their documentation but haven't been tried yet, and neither has any of them on Windows.

## What it touches

Showcase doesn't use the network. It runs programs that come with macOS (such as `sips`, `qlmanage`,
`afconvert` and `osascript`), the ones for Linux [listed above](#what-it-needs), or on Windows the one it made
itself, and `herdr-app` or `herdr`. It reads
the files it lists, plus any you or an agent open in it, and keeps copies for display in
`~/.config/herdr-app/data/showcase`, or for the TUI in
`~/.local/state/herdr/plugins/tarumzu.showcase`. Copies older than two days are deleted the next time it opens.

## Limits

- Folders on another machine aren't supported, and neither are folders in WSL.
- On Linux and Windows, HTML is shown as its source. In the TUI on Windows, SVG is too.
- On Windows, ogg and opus files play without a waveform.
- On Linux, new files in folders that Git ignores take up to 5 seconds.
- It lists the newest 30 files of each kind, up to eight folders deep, and skips folders such as
  `node_modules`. In a home folder or at the top of a disk it only looks at the folder itself.
- Text is shown up to 64 KB.
- Cmd+click on a file path in a terminal opens it in Showcase only in a layout of your own (one
  you duplicated), not in the one that ships with Herdr.

[RECIPE.md](herdr-app/RECIPE.md) describes the mod closely enough for an agent to build its own version.

## License

[MIT](LICENSE)
