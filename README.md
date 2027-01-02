# Showcase

See and hear what your agents make, right beside the terminal. Showcase lists the files that were made in
your project, newest first, and previews each new one by itself.

It comes as a mod for the [Herdr](https://herdr.dev) desktop app and as a plugin for Herdr's TUI, for macOS,
Linux and Windows.

![Files are made in a terminal, and Showcase beside it moves to each one: a picture, a sound that plays, a PDF whose pages turn, and three pictures that are compared](screenshots/demo.webp)

*Small scripts stand in for an agent here. The timing is real.*

| | Files | In Showcase |
|---|---|---|
| **Pictures** | png, jpg, gif, webp, svg, bmp, tiff, heic, avif | Zoom in, and compare up to four side by side |
| **Sounds** | mp3, wav, m4a, aac, aiff, flac, caf, ogg, opus | A player with a waveform, a seek bar and a volume that stays as you set it |
| **Videos** | mp4, mov, m4v, webm | A still. Click to play in your default app |
| **Documents** | pdf, md, txt, csv, tsv, html, Word, Excel, PowerPoint, rtf | PDF page by page, and text you can select |
| **Packages** | apk, aab, ipa, zip, dmg | Size, time, and buttons for the path and the folder |

| Sound | Video | PDF |
|---|---|---|
| ![The sound player, with a waveform, a seek bar, a pause button and the volume](screenshots/sound.png) | ![A still from a video with a play button on it](screenshots/video.png) | ![The second of three pages of a PDF](screenshots/pdf.png) |

### Point at what should change

![A boat in a picture is marked with the mouse, its position appears in the agent's input, "make these sails red" is typed after it, and the picture comes back with red sails](screenshots/mark.webp)

Press **Mark**, drag over a part of the picture, and press **Part to agent**. Your agent's input gets the picture
and the position, and you say what should change. *A small script stands in for the agent here, too.*

## Set up

Open the part for your system. **Everything after these three is the same on all of them.**

<details>
<summary><b>macOS</b></summary>

#### Desktop app

It needs `git`, which macOS offers to install if it is missing. Open Herdr once first, so that its folder is there.
Then, in a terminal in Herdr:

```sh
git clone https://github.com/tarumzu/herdr-showcase.git
cp -R herdr-showcase/herdr-app/mods/showcase ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/showcase
```

The last line only checks that the mod loads.

To update it later, run this in the same folder:

```sh
git -C herdr-showcase pull
cp -R herdr-showcase/herdr-app/mods/showcase ~/.config/herdr-app/mods/
```

#### TUI

It needs Herdr 0.9.5 and Node.js 22.18, or newer.

```sh
herdr plugin install tarumzu/herdr-showcase
```

To update it later, run `herdr plugin update tarumzu.showcase`.

To open it with a key, add this to `~/.config/herdr/config.toml` and run `herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+a"
type = "plugin_action"
command = "tarumzu.showcase.open"
description = "Showcase"
```

#### Files that agents open

*If you like, and for the desktop app only.* With this, a file that an agent opens with `open` comes up in Showcase.
Run it once, then start your agents in a new terminal.

```sh
for f in ~/.zshrc ~/.zprofile; do
  echo '[ -z "$HC_TERMINAL_ID" ] || PATH="$HOME/.config/herdr-app/mods/showcase/bin:$PATH"' >> $f
done
```

With bash, use `~/.bashrc` and `~/.bash_profile`. What you type yourself still goes to the real `open`, and so do links, folders, web
pages, zip and dmg files, and calls with options. Codex and Antigravity CLI may ask for your permission here, because of
their sandboxes. Codex also needs `--no-daemon` when you start it by typing: `codex --no-daemon`.

</details>

<details>
<summary><b>Linux</b></summary>

#### Programs it uses

They do what macOS and Windows have built in. On Debian and Ubuntu:

```sh
sudo apt install git ffmpeg jq poppler-utils librsvg2-bin
```

| Program | For |
|---|---|
| `git` | Getting Showcase, and its updates |
| `ffmpeg` | Pictures, sounds and videos |
| `poppler-utils` | PDF |
| `librsvg2-bin` | Thumbnails of SVG files |
| `jq` | Files that agents open or look at |
| LibreOffice, if you want it | Word, Excel, PowerPoint and RTF |
| ImageMagick, if you want it | Pictures that `ffmpeg` can't read, such as some HEIC and moving WebP files |
| `wl-clipboard` or `xclip`, if you want it | Copying a path in the TUI |

#### Desktop app

Open Herdr once first, so that its folder is there. Then, in a terminal in Herdr:

```sh
git clone https://github.com/tarumzu/herdr-showcase.git
cp -R herdr-showcase/herdr-app/mods/showcase ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/showcase
```

The last line only checks that the mod loads.

To update it later, run this in the same folder:

```sh
git -C herdr-showcase pull
cp -R herdr-showcase/herdr-app/mods/showcase ~/.config/herdr-app/mods/
```

#### TUI

It needs Herdr 0.9.5 and Node.js 22.18, or newer.

```sh
herdr plugin install tarumzu/herdr-showcase
```

To update it later, run `herdr plugin update tarumzu.showcase`.

To open it with a key, add this to `~/.config/herdr/config.toml` and run `herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+a"
type = "plugin_action"
command = "tarumzu.showcase.open"
description = "Showcase"
```

#### Files that agents open

*If you like, and for the desktop app only.* With this, a file that an agent opens with `xdg-open` comes up in Showcase.
Run it once, then start your agents in a new terminal.

```sh
for f in ~/.bashrc ~/.profile; do
  echo '[ -z "$HC_TERMINAL_ID" ] || PATH="$HOME/.config/herdr-app/mods/showcase/bin/linux:$PATH"' >> $f
done
```

If you have `~/.bash_profile`, use it in place of `~/.profile`. With zsh, use `~/.zshrc` and `~/.zprofile`. What you type yourself still goes to the real `xdg-open`, and so do links, folders, web
pages, zip and dmg files, and calls with options. Codex and Antigravity CLI may ask for your permission here, because of
their sandboxes. Codex also needs `--no-daemon` when you start it by typing: `codex --no-daemon`.

</details>

<details>
<summary><b>Windows 10 or 11</b></summary>

#### Desktop app

It needs [Git](https://git-scm.com). Open Herdr once first, so that its folder is there. Then, in a terminal in
Herdr, with PowerShell:

```powershell
git clone https://github.com/tarumzu/herdr-showcase.git
Copy-Item -Recurse herdr-showcase\herdr-app\mods\showcase "$HOME\.config\herdr-app\mods\showcase"
herdr-app check "$HOME\.config\herdr-app\mods\showcase"
```

The last line only checks that the mod loads.

To update it later, run this in the same folder:

```powershell
git -C herdr-showcase pull
Copy-Item -Recurse -Force herdr-showcase\herdr-app\mods\showcase\* "$HOME\.config\herdr-app\mods\showcase"
```

#### TUI

It needs Herdr 0.9.5 and Node.js 22.18, or newer.

```powershell
herdr plugin install tarumzu/herdr-showcase
```

To update it later, run `herdr plugin update tarumzu.showcase`.

To open it with a key, add this to `%APPDATA%\herdr\config.toml` and run `herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+a"
type = "plugin_action"
command = "tarumzu.showcase.open-windows"
description = "Showcase"
```

#### Good to know on Windows

The first time you open Showcase, it takes a few seconds to make a small program from
[its source](herdr-app/mods/showcase/platform/windows/showcase.cs), with the compiler that is part of Windows.

A few kinds of file need something more:

| Program | For |
|---|---|
| HEVC Video Extensions, from Microsoft Store | HEIC pictures |
| AV1 Video Extension, from Microsoft Store | AVIF pictures |
| LibreOffice | Word, Excel, PowerPoint and RTF |

</details>

For the desktop app you can also ask an agent in Herdr, on any system: *Add the mod in
github.com/tarumzu/herdr-showcase/tree/main/herdr-app to my Herdr.*

If a program is missing, the rest still works, and the preview says what it needs.

## Use

*The same on macOS, Linux and Windows.*

### In the desktop app

Press `Ctrl+Shift+P` (`Cmd+Shift+P` on macOS), type `showcase`, and choose one:

- **Showcase: Open beside** opens it beside the terminal, to stay there.
- **Showcase: Open in a dialog** opens it over the window. `Esc` closes it.

<img src="screenshots/compare.png" width="420" alt="Three versions of a picture side by side, and the list where each has a box to tick">

You can drop a file on Showcase to see it, and drag one from the list into a terminal. Rest the pointer on a name to
see all of it, with its folder.

- **To agent** puts the file into your agent's input, so that you can go on with what should change. After a picture
  comes its name, as Codex only knows a copy: `[Image #1] (art/harbor.png)`. It isn't sent until you press `Enter`.
  The path passes through the clipboard: a text you had copied is put back, a picture isn't.
- **Mark** adds which part of a picture you mean, as [shown above](#point-at-what-should-change). It isn't there for
  SVG files and earlier versions.
- **Zoom** with a pinch, with `Ctrl` or `Cmd` and the mouse wheel, or with **−** and **+**. Drag the picture to move it.
  A click switches between fitted and actual size.
- **Compare** adds a box to each picture in the list. The ones you tick, up to four, are shown side by side and zoom
  together. If a file was made again in the same place, its earlier versions are listed below it, to tick them too.
- **‹ Version 2 / 3 ›** appears below such a file, to go through its versions without comparing.

### In the TUI

![Herdr's TUI with Showcase beside a terminal: a picture, its size and age, and the list of files](screenshots/tui.png)

Press the key you set, or run `herdr plugin action invoke` with the command you set for it. Then click the pane,
or move to it. Pictures are sharp in terminals with the Kitty graphics protocol, such as Ghostty and kitty.
Others get blocks of color.

`a` puts the file into your agent's input, without sending it. Once a picture was made again, `←` and `→` go
through its versions.

### Keys

| Key | | Where |
|---|---|---|
| `↑` `↓` or `k` `j` | Previous or next file | Both |
| `a` | Put the file into the agent's input, and in the app the marked part | Both |
| `Space` | Play or pause a sound, or open a video. In the app also: a picture fitted or in actual size | Both |
| `←` `→` | Back or forward 5 seconds in a sound, one page in a PDF, or one version of a picture | Both |
| `-` `+` | Quieter or louder. In the app also: zoom a picture | Both |
| `m` | Mute. In the app also: mark a part of a picture, to drag over it | Both |
| `0` | Fit the picture again | App |
| `s` `x` | Compare, and tick the chosen picture or version | App |
| `PgUp` `PgDn` | Scroll a text | TUI |
| `o` `r` `c` | Open the file, show it in its folder, or copy its path | TUI |
| `f` `l` | Show one kind of file, or turn **Latest** on or off | TUI |
| `b` | Draw pictures with blocks, for a terminal that leaves them empty | TUI |
| `q` | Close | TUI |

Drag the seek bar and the volume, or click anywhere on them. In the TUI, click **Volume** to mute.

### Latest and the order of the list

While **Latest** is on, the preview moves to each new file, but never cuts off a sound that is playing.
Choosing a file yourself turns it off.

Once an agent has shown a file in the app, you can choose the order of the list, and with it what **Latest** follows:

- **Last updated** (default) lists everything by its age. Latest follows the newest file, and also shows what an agent
  shows you.
- **Shared first** puts what was shown at the top, the last one first, and the other files below. Latest follows what
  was shown last, and a file that is only saved doesn't take its place.

Files you open from a link or drop on Showcase count as shown, and so do pictures an agent only looks at, if you set
that up below.

## Show the pictures that agents look at

Files that an agent saves in the project come up by themselves. If you like, the desktop app can also show the
pictures that an agent only looks at, such as screenshots it takes to check its own work.

<details>
<summary><b>Set it up for your agent</b>: Claude Code, Codex, Antigravity CLI, OpenCode, Cursor, GitHub Copilot CLI, Gemini CLI and others</summary>

Open the part for your agent. If the file exists already, add the new part to what is there.

- **macOS and Linux:** copy it as it is.
- **Windows:** open Showcase once first. Then replace `sh ~/.config/herdr-app/mods/showcase/on-read.sh` with this,
  with your own name in it:

  ```
  C:/Users/you/.config/herdr-app/data/showcase/bin/showcase-cli.exe on-read
  ```

<blockquote>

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

**In Herdr, Codex needs `--no-daemon`.** Herdr's **+** button adds it for you. When you type the command, add it yourself:
`codex --no-daemon`, or `codex resume --no-daemon`. Without it, a server that all your Codex sessions share runs the hooks and
commands. It doesn't know which terminal you are in, so nothing comes up in Showcase.

</details>

<details>
<summary><b>Antigravity CLI</b>: <code>~/.gemini/config/hooks.json</code></summary>

```json
{
  "showcase": {
    "PostToolUse": [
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
<summary><b>OpenCode</b>: <code>~/.config/opencode/plugins/</code></summary>

```sh
mkdir -p ~/.config/opencode/plugins
ln -s ~/.config/herdr-app/mods/showcase/opencode.js ~/.config/opencode/plugins/showcase.js
```

On Windows, copy the file there instead. Nothing has to be replaced in it.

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

Then start Cursor again. A session that was already open may not pick up the new hook.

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
<summary><b>Gemini CLI</b>: <code>~/.gemini/settings.json</code></summary>

Gemini CLI is for company plans and paid API keys now. With a personal Google account, use Antigravity CLI.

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
<summary><b>Any other agent</b>: its instructions file, such as <code>AGENTS.md</code></summary>

```md
To show me a file, run `sh ~/.config/herdr-app/mods/showcase/show.sh <file>...`
```

On Windows: `C:/Users/you/.config/herdr-app/data/showcase/bin/showcase-cli.exe show <file>...`

</details>

</blockquote>

Claude Code, Codex 0.180 and OpenCode 1.15 were tried on macOS, and so was Cursor's CLI, with `cursor-agent -p`
only. The parts for the others follow their documentation but haven't been tried yet, and none has been tried on Windows.

</details>

## Good to know

**What differs between systems**

| | macOS | Linux | Windows |
|---|---|---|---|
| HTML | A picture of the page | Its source | Its source |
| Word, Excel, PowerPoint, RTF | A picture of the start | The same, with LibreOffice | The same, with LibreOffice |
| SVG in the TUI | A picture | A picture | Its source |
| ogg and opus | With a waveform | With a waveform | Without a waveform |
| caf | Any | Any | Only without compression |
| Changing the volume while a sound plays | At once | After a break of a moment | At once |
| New files in folders that Git ignores | At once | Within 5 seconds | At once |
| Files that agents open | With `open` | With `xdg-open` | Not available |

**The same on all of them**

- Folders on another machine or in WSL aren't supported.
- Source code and settings files aren't listed, because every edit would come up as the newest file.
- It lists the newest 30 files of each kind, up to eight folders deep, and skips folders such as
  `node_modules`. In a home folder or at the top of a disk it only looks at the folder itself.
- Other Git worktrees inside the project are whole copies of it. Of those it lists only what was made there, up to ten
  more files of each kind: not what Git put there, or what the project has as well. What an agent shows you always comes
  up, and a terminal inside a worktree lists all the files of that worktree.
- Earlier versions are the ones Showcase saw while it was open, of pictures up to 10 MB and of documents you looked at.
  It keeps up to ten of each, for about three days.
- Text is shown up to 64 KB. What is inside a package isn't shown.
- A program or script that an agent shows you can be read, but not opened from here, as that would run it.
- A file that is only in iCloud or OneDrive has no small picture in the list until it is downloaded.
- Clicking a file path in a terminal opens it in Showcase only in a layout of your own (one you
  duplicated), not in the one that ships with Herdr.
- The interface is in Japanese if that is your system's first language, and in English otherwise.

**What it touches.** Showcase doesn't use the network. It reads the files it lists, plus any you or an agent open in
it, and runs programs of your system, the ones named under [Set up](#set-up), and Herdr's own. Copies for display
and for comparing are kept in `~/.config/herdr-app/data/showcase`, or for the TUI in the plugin's state folder. Those older than three days are deleted the next time it opens.

**To remove it** from the desktop app, delete `~/.config/herdr-app/mods/showcase` and
`~/.config/herdr-app/data/showcase`. From the TUI, run `herdr plugin uninstall tarumzu.showcase`. Then take out
what you added to other files: the key, the `PATH` line and [the part for your agent](#show-the-pictures-that-agents-look-at).

[RECIPE.md](herdr-app/RECIPE.md) describes the mod closely enough for an agent to build its own version.

## Working on it

It is written in TypeScript. The TUI runs that as it is; for the app, `npm run build` makes the JavaScript in
`herdr-app/mods/showcase` from `herdr-app/src`. After `npm ci`:

```sh
npm run build && npm run lint && npm run typecheck && npm test
```

A pull request that changes `version` in `herdr-plugin.toml` makes a [release](https://github.com/tarumzu/herdr-showcase/releases) when it is merged.

## License

[MIT](LICENSE)
