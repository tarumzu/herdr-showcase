# Showcase for Herdr's desktop app

### → [Go to the main page](https://github.com/tarumzu/herdr-showcase#readme)

The setup for macOS, Linux and Windows, the keys and everything else are there. This is the short version.

See and hear what your agents make, right beside the terminal. Showcase lists the files that were made in
your project, newest first, and previews each new one by itself: pictures, sounds, videos, PDFs, documents
and app packages. It runs on macOS, Linux and Windows.

![Files are made in a terminal, and Showcase beside it moves to each one: a picture, a sound that plays, a PDF whose pages turn, and three pictures that are compared](../screenshots/demo.webp)

## Install

Ask your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/tarumzu/herdr-showcase/tree/main/herdr-app
```

Or do it yourself, with **[the steps for macOS, Linux and Windows](../README.md#set-up)**. Linux needs a few programs
first, and they are listed there.

Then press `Ctrl+Shift+P` (`Cmd+Shift+P` on macOS), type `showcase`, and choose **Showcase: Open beside**.

## What it touches

- **No network.** Nothing is sent, and nothing is fetched.
- **It reads** the files of your terminal's project that it lists, and any that you or an agent open in it. It doesn't
  write to your project.
- **It runs** programs of your system, and `git` only to read. On Windows it first makes a small program from
  [its source](mods/showcase/platform/windows/showcase.cs), and again after an update, with the compiler that is part of Windows.
- **It keeps** copies for display and for comparing in `~/.config/herdr-app/data/showcase`. Those older than three days
  are deleted the next time it opens.

Nothing outside of Herdr is changed. Two extras would do that, and they are [up to you](../README.md#set-up): files that
agents open come up in Showcase, and so do the pictures that they look at.

## More

- [Everything it does](../README.md), with the kinds of files and the [keys](../README.md#keys)
- [Show the pictures that your agents look at](../README.md#show-the-pictures-that-agents-look-at)
- [Showcase for Herdr's TUI](../README.md#set-up), a plugin with the same list and previews
- [Releases](https://github.com/tarumzu/herdr-showcase/releases)
- [RECIPE.md](RECIPE.md), the brief to build it from scratch
