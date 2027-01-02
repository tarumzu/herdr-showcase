# Showcase

A pane beside the terminal that shows what agents make. It lists the pictures, sounds, videos,
documents and app packages in the focused terminal's project, newest first, with a large preview of
one of them: a picture, a sound player with a waveform, a still from a video, or a document. When a new file
appears, the preview moves to it. Agents can also put files there themselves.

![Showcase](preview.png)

## What you see

One column, all colors from `theme()`, 13px text. From top to bottom:

1. **Header, 40px**, with a border below. On the left the project folder's name in `muted`. On the
   right, 24px-high text buttons (12px, 6px corners; `selected` background when on): All, then one
   filter for each kind that has files: Images, Audio, Video, Docs, Other. A 1px divider, then
   Latest. In a dialog, also Close.
2. **Preview**, the space that is left, with 12px padding:
   - *Picture:* fitted and centered, not enlarged by itself. Below it a 32px row: on the right −, the scale in
     percent and +. If the picture was made again, on the left ‹, `Version 2 / 3 · 5 min ago` and ›. Then a Compare
     button, if there is another picture in the list or an earlier version is shown, and Mark. These two have a 1px
     border, as the buttons in 3 do. All of it moves closer together below 340px.
   - *Compared:* two to four pictures, drawn as if they were as wide as the widest, each under an 11px caption in `dim`: its name,
     or "Version 1" with its age and "Now" for versions of one file. The oldest is first. They are in one row or in several,
     whichever makes them largest.
   - *Sound:* 72 bars, up to 560px wide and 24–120px tall, `accent` up to the playhead and `border`
     after it. Below them, just as wide, the position, a seek bar and the length. Below that a 40px round
     play/pause button in `solid` in the middle, and on the right a speaker that mutes and an 88px volume bar.
     Both bars are 4px high, `accent` up to a 12px knob and `border` after it.
   - *Video:* a still with a 48px round play button in the middle.
   - *PDF:* one page on white with a 1px border. With more than one page, ‹, `2 / 5` and ›
     on the left of the row below it.
   - *Markdown:* rendered. *Text, CSV, TSV:* a code block. Both can be selected and scrolled.
   - *HTML, Word, Excel, PowerPoint, RTF:* a picture of it, on white. HTML on Linux and Windows: its source.
   - *apk, aab, ipa, zip, dmg (Other):* a 44px box icon, the name, the size with the date and time,
     and the Copy path and Finder (on Linux and Windows, Folder) buttons. Any other file that is dropped or
     given by an agent is shown as text, else as Quick Look's picture, else like this.
3. **Details, 44px**, with a border above. The file name over an 11px line in `dim`: pixel size for
   pictures and videos, "start only" for Office and RTF files, length, file size, age; those of the
   version that is shown. On the right To agent, filled with `solid`, if there is a terminal in the tab, then Copy path,
   Finder and Open with a 1px border. Copy path and Finder aren't here if the preview has them, and Open isn't for apk, aab and ipa,
   which nothing on a computer opens, nor for programs and scripts, which it would run.
4. **Order, 30px**, with a border above, only once a file was shared: given by an agent, opened from a link or a command,
   or dropped. On the right Last updated and Shared first, as the buttons in 1.
5. **List**, up to 36% of the height, scrolling. Rows are 48px: a 36px thumbnail, or an icon for
   sounds, text and Other; the name over its folder; the age on the right. The chosen row has `selected`
   behind it. While comparing, only pictures are listed, each with a 16px box to tick on the right.
   Below a picture that was made again are its earlier versions, the newest first, 24px further in: a thumbnail,
   `Version 2`, the age and a box of its own.
   With four ticked, the other boxes are faint and do nothing, and "Up to 4" is next to Compare.

Narrower than 340px, the folder name goes away, and below 400px Copy path and Finder. Below 380px the header's buttons
move closer together, so that they fit down to about 300px. The filters scroll sideways below that.

All wording exists in English and Japanese. Japanese is used if it is the first of the
preferred languages in macOS (`defaults read -g AppleLanguages`) or Windows, or the locale's on Linux.

With no files it says "Nothing here yet" and what would appear here. There are also
messages for looking, loading, a folder on another machine, an unreadable folder, a file that can't
be previewed, and a program that has to be installed first.

## How it behaves

- **Which folder:** the git root of the focused terminal's folder, or the folder itself. While the
  keyboard is in Showcase, the terminal used last in this tab. It changes when the focus does.
- **Agent status:** not shown. Working, blocked, done and idle look the same.
- **Following:** while Latest is on, a new file takes over the preview (see Order), but not while a sound
  plays; it catches up when the sound ends or is paused and something changes. Choosing a file by
  hand turns following off.
- **Order:** at first all files are listed newest first, and Latest follows the newest one. What an agent gives is shown
  as well, until there is a newer file. With Shared first, the shared files are at the top, the last one first and up to 20
  of them, and the others below. Latest then follows the top one, so a file that is only saved doesn't take its place,
  unless none was shared yet. The choice is one for all tabs, kept for the next time in `data/showcase/order`. Which files were
  shared isn't kept, and each project has its own: in another one only those that are in it count. When another file takes over the preview, the list scrolls to it.
- **Changed files:** a file rewritten on disk is loaded again. A deleted one leaves the list.
- **Clicks:** a row shows that file. A picture or page switches between fitted and actual size. A video opens in the default app. The waveform seeks. The
  seek bar moves the position when it is let go, the volume bar is heard at once. Dragged to nothing it mutes, and
  the speaker brings back the volume from before.
- **Resting the pointer** on a row or on the name in the details shows all of the name, which may be cut short, in
  Herdr's `tooltip`. Below it is the folder, from the project on, or the whole path if the file is elsewhere. On a
  caption it shows all of that, and on the project's name the path. This label doesn't wrap: break what is long into
  lines of 60 letters, or 36 if some are as wide as those of Japanese, after a `/`, `.`, `_`, `-` or space if there is
  one in the second half.
- **Keys:** up/down or k/j step through the list. Space plays or pauses a sound, opens a video, or
  switches between fitted and actual size. Left/right move 5 seconds in a sound, one page in a PDF or one
  version of a picture. Minus and plus change the volume by 10, or zoom a picture. M mutes, or is Mark for a picture, 0 fits the picture,
  S is Compare, X ticks the chosen picture and A is To agent.
- **Zoom:** from 10% to 800%, in steps with the buttons, freely with a pinch or the wheel with Ctrl or Cmd, around
  the pointer. The wheel or a drag moves a picture that is larger than its space, up to its edges. Another file
  starts fitted; the same file made again keeps the zoom.
- **Versions:** each picture in the list up to 10 MB is copied when it is seen, and what is drawn of a document when it is
  looked at. Up to ten earlier ones are offered, without those that were the same as the next or replaced within two seconds.
- **Comparing:** nothing is compared by itself, as a name may have been used again for something else. Compare ticks
  the picture that is shown; with an earlier version, that and the file as it is now. All zoom and move together. A
  filter, Latest or a file from an agent ends it.
- **To agent:** pastes the path into the terminal of the tab where an agent runs, preferably the one used last, and
  moves the keyboard there. Agents take a path that is pasted alone for the picture itself, and Codex tells its model
  only where a copy of it is. So for a picture, but not SVG, `(art/harbor.png)` is pasted 0.2 seconds later: the file as
  it is called in the terminal's folder, or its whole path. A shell only gets the path, unless a part is
  marked. It never presses Enter, and does
  nothing but say so while the agent waits for an answer.
- **Mark:** only if there is a terminal in the tab, for a picture as it is now, but not for SVG, whose size isn't known.
  While it is on, a drag over the picture draws a frame of 2px `accent` and 1px white, also from the lower right and up
  to the picture's edge if the mouse goes past it. A click takes the frame away. It stays where it is when the picture
  is zoomed. To agent is then Part to agent, and pastes `(art/harbor.png: the part at x 20-220, y 20-120 of 792x396)`
  after the path, in pixels of the picture as it is seen, turned upright. That ends marking, and so does another file,
  version, filter, or the file made again. Meanwhile new files, also from an agent, are listed but don't take over the
  preview until it ends.
- **Volume:** one for all sounds, kept for the next time.
- **Filters:** choosing one moves the preview to a file of that kind, unless a sound is playing.
- **Dragging:** a file dropped from another app is shown. Rows can be dragged out as file paths.
- **Closing** the pane or quitting Herdr stops the sound, even right after play was pressed.
- **From an agent:** `show.sh <file>...` shows the first file and lists the rest. It uses the pane in
  that terminal's tab, or splits one off to the right, and leaves the keyboard and the shown tab alone.
- **What moves:** the playhead and its clock, four times a second while a sound plays.

## Built from

One mod, `mods/showcase/`. No layout and no shipped mods.

The four `.js` files at its top are made from the TypeScript in `herdr-app/src` of the repository by
`npm run build`, which only takes the types out: Herdr runs JavaScript, and installs a mod as it is.
Change the TypeScript, not them.

- `mod.json`: `"place": "none"`, focusable, a dialog of 760px by 85% height, two palette entries
  (`pane.split` to the right with this mod, and `mod.open`), and a link rule for file paths.
- `common.js`: the kinds of files, the wording, and how sizes and times are written.
- `main.js`: the view. From `herdr`: `focused`, `panes`, `spaces`, `props`, `exec`, `watchFolder`,
  `nextCommand`, `notify`, `run`, `settings`, `theme`, `window`, `home`, `appHome`, `checking`,
  `closeOverlay`. From `gpui-base`: `ScrollHandle`, `Slider` and `TextView`.
- Its `props`: `file` (show this one and don't follow), `from` (the terminal an agent opened it
  beside, which gets the keyboard back), `overlay` (set by Herdr in a dialog).
- Its commands: `showcase.next`, `.prev`, `.play`, `.focus`, `.open:<path>`, and `.wake`, which does
  nothing and tells `show.sh` whether a copy is on screen.
- `media.sh`: everything that touches files, with `find`, `od`, `awk` and `iconv`. The rest
  differs between systems and is in `platform/<system>/tools.sh`, the same functions in each.
- `platform/macos`: only tools that ship with macOS: `sips`, `qlmanage`, `avmediainfo`, `afinfo`,
  `afconvert`, `lockf`, `osascript`. `player.js` (`AVAudioPlayer`), `page.js` (`PDFKit`) and
  `picture.js` (`ImageIO`) are JavaScript for Automation, run by `osascript`.
- `platform/linux`: `ffmpeg`, `ffprobe`, `ffplay` (in `player.sh`), `pdftoppm`, `pdfinfo`,
  `rsvg-convert`, `jq`, `flock`, `xdg-open`, and `soffice` and ImageMagick if they are there. A missing
  one ends the script with `needs: <name>` among the errors, which the view turns into a message.
- `platform/windows`: there is no `sh`, so one program takes the place of all of them. `showcase.cs` is its
  source, in C# 5. `build.ps1` makes `data/showcase/bin/showcase.exe` of it with the `csc.exe` that is part of Windows,
  the first time and whenever the source has changed, and `showcase-cli.exe` for agents, the same with a console. It has the commands of `media.sh`, and `show`, `on-read` and
  `player`. It reads pictures, PDF, video and sound through WinRT (`BitmapDecoder`, `PdfDocument`, `MediaClip`,
  `MediaTranscoder`, `MediaPlayer`).
- `link.js`: opens a clicked path in the dialog.
- `show.sh`: writes the paths to `data/showcase/open/<tab>`, which the view watches. `<tab>.pane`
  beside it holds the pane's id. It calls `herdr-app ls`, `status` and `do` with `pane.split`,
  `pane.resize`, `pane.focus` and `showcase.wake`. Calls take turns through a lock.
- `bin/open`: comes before `/usr/bin/open` in `PATH`. Passes media, documents, apk, aab and ipa that
  an agent opens to `show.sh`, and everything else to the real one. `bin/linux/xdg-open` does this for
  `xdg-open`, by running it.
- `on-read.sh`: a hook for after a tool has run, which passes the pictures that agents look at to
  `show.sh`. It takes the JSON of Claude Code (`Read`), Codex (`view_image`), Antigravity CLI and
  Gemini CLI (`read_file`), Cursor (`Read`) and Copilot CLI (`view`), and returns at once without
  printing. Antigravity CLI has its own shape: `toolCall.name` and `toolCall.args.Path`.
- `opencode.js`: the same for OpenCode, as a plugin that calls `on-read.sh`.
- Art: nine small SVG icons, for the five kinds of file plus play, pause, volume and muted.

## Watch out

- `image()` only reads files inside Herdr's folder and doesn't follow links. Copy what you show to
  `data/showcase/cache`, named by path, time and size, and delete copies older than three days.
- Opening the pane moves the focus to it, so "the focused terminal" is gone at once. Fall back to the
  terminal used last, then to the first one in the tab, or it stays on "looking" forever.
- `afplay` can't start partway through a file, so seeking needs `AVAudioPlayer`. That refuses the Ogg
  container without an error: play ogg and opus from a WAV copy made by `afconvert`.
- A player takes about 250ms to be heard, and its pid arrives after that. A pane closed in between
  would leave it playing, so give each view a marker file that its players watch.
- The volume changes while a player runs: write it to `data/showcase/volume`, which players read 20 times a second.
  `ffplay` can't be told, so `player.sh` starts it again where the sound is by then.
- Ears need more than half for half as loud: play at the square of what the bar shows.
- A `Slider` moves its own knob. Set its value from the position only while nobody drags it. Its knob starts at the top
  of the bar, so lift it by half the difference.
- Saving a mod's file reloads it without calling `close()`, so the first copy of a new version stops
  the players that the old one left.
- Text can be selected only if no `on_mouse_down` above it stops the event. It then has the keyboard,
  which is lost when another file replaces it: focus the view again, if its pane is the focused one.
- Start `watchFolder` before the scan, or a file made in between is missed. Never walk a home folder
  or a whole disk: scan only its top level every 5 seconds, without watching.
- Leave out folders such as `node_modules`, `.git` and build output. Judge a path by its place in the project: the
  project may itself be in such a folder. A file that an agent showed is kept up to date wherever it is.
- Other worktrees in the project are whole copies, as new as the worktree: they would fill the list. Agents work there
  too, so list what was made there, up to ten files of each kind beside the 30.
  - Know a worktree by its `.git` file, which leads to `worktrees/<name>` in a Git folder, without a list of tools. It
    counts in `.worktrees` and in any `worktrees` in a hidden folder, even if that Git folder isn't found, as with a path
    from a container. Elsewhere it counts if its `commondir` is the project's own or that of a project in the same
    folder. Compare those as folders, not as text: a path may be typed in other upper and lower case. In such a place
    there are also copies without a `.git` file, as a clone or what is left of a worktree. Compare those with the project.
  - What Git put there wasn't made there. Git knows: its index has the time and size that each file had when it was
    written (`ls-files --debug`). One that still has both wasn't made there, unless it was added (`diff-index --cached`)
    or committed there, which the worktree's own log tells (`log -g`). Don't go by times alone: Git notes a merge when it
    begins and a checkout when it ends, and a rebase also writes the agent's files again.
  - What a merge or cherry-pick brings in is added, too, if it stops at a conflict. It is the same as in `MERGE_HEAD` or
    `CHERRY_PICK_HEAD` then. In the log, `commit (cherry-pick)` isn't a commit of the agent's own.
  - While Git writes files, its folder for the worktree has an `index.lock`, and the index tells nothing of them yet:
    leave out what is newer than the lock, or the list would jump to it. Nothing tells when Git is done: as long as
    something was left out for that, look again every 5 seconds. A lock older than ten minutes was left behind.
  - Git may run programs that the settings of a project name, and fetch what is missing. Turn off `core.fsmonitor` and
    `log.showSignature`, allow no protocol, and don't let it compare what is in the files, which calls filters. On a Mac,
    see with `xcode-select -p` whether `/usr/bin/git` is more than a note to install it. On Windows look for `git.exe` in
    `PATH` yourself, or one in the folder that this runs in would be started.
  - If Git can't be asked, as in a worktree that was made in a container, or keeps no log there, all files count as
    checked out that are no more than ten seconds newer than its `.git` file.
  - Leave out what is the same in the project that the worktree belongs to, at the same place: tests and builds write
    hundreds of files again as they were. Compare what is in them if they are as long, as a package or a text can change
    and stay so. Once five of a kind were the same, take the others for the same, too.
  - Look two folders deeper than usual where worktrees are kept: a project only begins there after two or three.
  - Submodules (they have a `.git` file, but no `commondir`), worktrees of a project somewhere else, and a plain folder
    called `worktrees` are like any other folder. So is everything in a project without files of its own in Git (no
    `index`, or `bare = true`): it holds worktrees. Of a submodule in a worktree, what the project doesn't have as well
    counts as made there.
- When a folder is moved in or out, only its own path is reported, not the files in it.
- Find the git root by walking up to `.git`. On a Mac without Apple's developer tools, `git` asks to
  install them.
- Photos taken upright are often stored lying down with a note to turn them, which `image()` and
  terminals may not heed. Turn the pixels, and give the turned size.
- macOS puts `._name.png` beside `name.png` on drives that aren't its own format, and Office puts
  `~$name.docx` beside an open document. Leave both out.
- Leave source code out of the list. Every edit would be the newest file.
- `qlmanage -t` never ends for a file it has no picture for, such as a zip or an apk. Stop it after a
  while: 30 seconds for documents and videos, 8 for thumbnails, 3 for types that aren't listed. Look at
  the first bytes before, as a damaged video or document takes just as long.
- Android builds fill `build/intermediates` with pictures and half-made packages. Skip it.
- `sips` draws only the first page of a PDF. CSV files from Excel in Japan are often Shift_JIS, and in
  the West Windows-1252, much of which also passes for Shift_JIS: look for kana or two common kanji in a row.
- White pages vanish on a light theme without the border.
- `pane.resize` by 0px tells whether a pane still exists, also in a hidden tab. Without that check
  `show.sh` opens a second pane.
- Codex runs each command in a login shell (`zsh -lc`), where macOS puts `/usr/bin` first in `PATH`
  again, so `bin` has to be added in `~/.zprofile` too. Its sandbox can't reach Herdr; its hooks can.
- Without `--no-daemon`, Codex 0.180 runs hooks and commands in a server that its sessions share. There
  `HC_TERMINAL_ID` is empty, so neither the hook nor `bin/open` shows anything in Showcase.
- Antigravity CLI tries a command in its sandbox first, where `bin/open` can't reach Herdr, and then again outside it.
- `bin/open` leaves alone what a person types: its output is on the terminal. Gemini CLI gives
  commands a terminal of their own, so look for a second one among the parent processes.
- The view's own Open must call `/usr/bin/open` by its full path, or `bin/open` sends the file back.
- The link rule does nothing in the shipped `main` layout, which has no `link_handlers`. A duplicated
  layout gets the rule.
- Limits: 30 files of each kind, 8 folders deep, 64 KB of text, 4096px pictures, 1600px pages.
  Folders on other machines and in WSL aren't supported. macOS, Linux and Windows.
- On Linux `watchFolder` leaves out folders that Git ignores, where builds go: scan every 5 seconds too.
- LibreOffice can't share its profile with a copy that is open. Give it one of its own.
- On Windows `exec()` calls wait for each other and hold up typing while a program starts: make few, and draw
  several thumbnails in one. It also waits for anything that inherits the program's output, so start players
  with `UseShellExecute`.
- On Windows `watchFolder` reports `\\?\C:\...`, and `appHome()` has backslashes. Use `/` everywhere, and give the
  path back with `\` where people see or copy it.
- `MediaPlayer` never says that a file is open on a thread marked `[STAThread]` that doesn't handle messages. The
  clipboard and Explorer need such a thread, so give them one of their own.
- A program for Windows that has a console flashes it up. Make it with `/target:winexe`. PowerShell doesn't wait for
  such a program or show what it says, so agents need one with a console.
- Windows doesn't play AIFF and CAF. Without compression they differ from a WAV only in the order of the bytes: make a
  copy as WAV.
- OneDrive's folders have the attribute of a link. Only the tag tells them apart. Drawing a file that is only in
  OneDrive or iCloud downloads it: leave its thumbnail out.
- Opening a script runs it, and agents can give any file. Offer Open only for types that are known to be harmless.
- `ffplay` is killed by its marker file through `player.sh`, since it can't watch one itself.

## Done when

- `herdr-app check mods/showcase` passes, and `herdr-app status` lists no errors with the pane open.
- Opened from the palette beside a terminal, it lists that project's files, newest first.
- A picture saved into the project appears in the preview by itself.
- A picture saved while a sound plays doesn't interrupt it.
- `herdr-app do showcase.play` plays the chosen sound and the bars fill up; running it again pauses.
- The seek bar and the volume can be dragged while a sound plays, and there is only ever one player.
- An `.ogg` file can be heard.
- After the pane is closed during a sound, no player process is left.
- `show.sh a.png` in a terminal without the pane opens one and the keyboard stays in the terminal.
  Running it again doesn't open a second.
- A broken picture shows "Couldn't preview this file" and the rest still works.
- It is readable in light and dark themes and in a pane 300px wide, in both languages.
