// What the TUI's pane draws, and how it reads keys, clicks and answers.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { stripVTControlCharacters as plain } from "node:util";
import type { Item, Kind, Look, Shown } from "../herdr-app/src/common.ts";
import { FITTED, captions, WORDS, edges, findVersions, folded, laid, moved, named, nextScale, partner, pointIn, showVersion, tiled, typed, versionShown, versionsOf, volumeAt, volumeFrom, volumeStep, volumeText, zoomed } from "../herdr-app/src/common.ts";
import type { View } from "../herdr-tui/draw.ts";
import { blocks, clean, cut, frame, kitty, read as parse, slider, waveform, width, wrap } from "../herdr-tui/draw.ts";
import { REPO, WINDOWS, folder, read, sh, write } from "./helpers.ts";

const now = Math.floor(Date.now() / 1000);
const item = (path: string, kind: Kind, more?: Partial<Item>): Item => ({ path: `/p/${path}`, kind, mtime: now - 7200, size: 2048, ...more });
const view = (more?: Partial<View>): View => ({ lang: "en", words: WORDS.en, mac: false, all: [], list: [], filter: "all", follow: true, status: "ready", root: "/p", item: null, shown: null, from: 0, scroll: 0, position: 0, playing: false, volume: { level: 100, muted: false }, message: null, blocks: null, lines: () => [], ...more });
const only = (one: Item, shown: Partial<Shown>) => view({ all: [one], list: [one], item: one, shown: { key: "k", status: "ready", ...shown } });

test("a pane is exactly as large as it is told, whatever is in it", () => {
  const many = Array.from({ length: 40 }, (_, i) => item(`some/folder/とても長い名前のファイル ${i} with a long name.png`, "image"));
  const views = [view(), view({ status: "loading" }), view({ status: "error" }), view({ lang: "ja", words: WORDS.ja }),
    only(many[0], { file: "x", w: 1600, h: 1000 }), only(many[0], { status: "loading" }), only(many[0], { status: "error" }),
    { ...view({ all: many, list: many, item: many[30]!, shown: { key: "k", status: "ready", file: "x", w: 9, h: 9 } }) },
    only(item("a.wav", "sound"), { duration: 65, peaks: Array(72).fill(50) }), only(item("a.pdf", "doc"), { file: "x", w: 9, h: 9, page: 2, pages: 3 }),
    only(item("a.mp4", "video"), { file: "x", w: 9, h: 9, duration: 5 }), only(item("a.apk", "other"), {}),
    { ...only(item("a.md", "doc"), { text: "x", cut: true }), lines: (n: number) => wrap("日本語 and English ".repeat(90), n) }];
  for (const v of views) for (const [w, h] of [[24, 9], [31, 27], [42, 29], [80, 24], [200, 60], [10, 4]] as const) {
    const { rows, box } = frame({ ...v }, w, h);
    assert.equal(rows.length, h, `${w}x${h}`);
    for (const row of rows) assert.ok(width(plain(row)) <= w, `${w}x${h}: ${plain(row)}`);
    if (box) assert.ok(box.y + box.rows <= h && box.rows > 0);
  }
});

test("the list keeps the chosen file in sight, and says where it is", () => {
  const list = Array.from({ length: 40 }, (_, i) => item(`art/${i}.png`, "image"));
  const { rows, hits } = frame(view({ all: list, list, item: list[30]!, shown: { key: "k", status: "loading" } }), 60, 30);
  const row = rows.findIndex(r => /^\x1b\[7m 30\.png {2}art +2 h ago/.test(r)); // eslint-disable-line no-control-regex
  assert.ok(row > 0);
  assert.deepEqual(hits.find(h => h.y === row), { y: row, x0: 0, x1: 60, act: "select", path: "/p/art/30.png" });
});

test("a click on the waveform or a tab does what is drawn there", () => {
  const sound = frame(only(item("a.wav", "sound"), { duration: 65, peaks: Array(72).fill(50) }), 90, 30);
  const wave = sound.hits.filter(h => h.act === "seek" && !h.bar), play = sound.hits.find(h => h.act === "play")!;
  assert.equal(wave.length, 8);
  assert.equal(wave[0].x1 - wave[0].x0, 72);
  assert.match(plain(sound.rows[play.y]), /▶ {2}0:00 {2}●─+ {2}1:05/);
  for (const [act, end] of [["seek", 0], ["volume", 1]] as const) { // the knob is where a click on it goes
    const bar = sound.hits.find(h => h.act === act && h.bar)!, row = plain(sound.rows[bar.y]);
    assert.equal(row.slice(bar.x0, bar.x1).indexOf("●"), end * (bar.x1 - bar.x0 - 1));
    assert.match(row.slice(bar.x0, bar.x1), /^[━●─]+$/);
  }
  assert.ok(sound.hits.some(h => h.act === "mute"));
  for (const hit of sound.hits.filter(h => h.y === 0)) assert.equal(plain(sound.rows[0]).slice(hit.x0, hit.x1).trim(), hit.act === "follow" ? "Latest" : WORDS.en[hit.id!]);
});

test("nothing in a file or its name reaches the terminal as a command", () => {
  const evil = "a\x1b[2J\x07\x9b31m\u202eb\r\n.png";
  assert.equal(clean(evil), "a[2J31mb.png");
  assert.deepEqual(wrap("one\x1b]0;title\x07\ttwo", 40), ["one]0;title    two"]);
  const v = only(item(evil, "image"), { status: "loading" });
  for (const row of frame({ ...v, message: evil }, 60, 20).rows) assert.doesNotMatch(row.replace(/\x1b\[\d+m/g, ""), /[\x00-\x1f\x7f-\x9f\u202e]/); // eslint-disable-line no-control-regex
});

test("text is measured and wrapped by cells", () => {
  assert.equal(width("日本 ab"), 7);
  for (const [text, cells] of [["✅", 2], ["⭐⚡❌", 6], ["🟢", 2], ["❤️", 2], ["❤", 1], ["1️⃣", 2], ["🇯🇵", 2], ["é", 1], ["─▀⏸", 3]] as const) assert.equal(width(text), cells, text);
  assert.ok(wrap("✅❤️".repeat(50), 41).every(l => width(l) <= 41 && !l.startsWith("\ufe0f")));
  assert.equal(cut("✅✅✅", 5), "✅✅…");
  assert.equal(cut("日本語", 5), "日本…");
  assert.equal(cut("abc", 3), "abc");
  assert.deepEqual(wrap("日本語です\n\nhello big world", 9), ["日本語で", "す", "", "hello big", "world"]);
  assert.equal(wrap("x".repeat(25), 10).length, 3);
});

test("the bars keep their place and length whatever the time and the volume are", () => {
  for (const [lang, duration] of [["en", 3725], ["ja", 3725], ["en", 9]] as const) {
    const places = new Set<string>();
    for (const position of [0, 9, 71, 599, 600, 3725]) for (const volume of [{ level: 100, muted: false }, { level: 5, muted: false }, { level: 60, muted: true }]) {
      const { hits } = frame({ ...only(item("a.wav", "sound"), { duration, peaks: Array(72).fill(50) }), lang, words: WORDS[lang], position: Math.min(position, duration), volume }, 60, 24);
      places.add(hits.filter(h => h.bar).map(h => `${h.x0}-${h.x1}`).join(" "));
    }
    assert.equal(places.size, 1, [...places].join(", "));
  }
});

test("the volume says when it is muted, and stays in sight in a small pane", () => {
  const sound = (more?: Partial<View>) => ({ ...only(item("a.wav", "sound"), { duration: 65, peaks: Array(72).fill(50) }), ...more });
  const text = (v: View, w: number, h: number) => frame(v, w, h).rows.map(plain).join("\n");
  assert.match(text(sound({ volume: { level: 60, muted: false } }), 60, 24), /Volume +━+●─+ {2}60%/);
  assert.match(text(sound({ volume: { level: 60, muted: true } }), 60, 24), /Volume +●─+ {2}muted/);
  assert.match(text(sound({ lang: "ja", words: WORDS.ja, volume: { level: 60, muted: true } }), 24, 9), /音量 +●─+ {2}消音/);
  assert.deepEqual([0, 0.5, 1, 7].map(part => plain(slider(5, part))), ["●────", "━━●──", "━━━━●", "━━━━●"]);
});

test("the waveform is colored up to the playhead", () => {
  const rows = waveform([0, 50, 100, 100], 4, 2, 0.5);
  assert.deepEqual(rows.map(plain), ["  ██", "▁███"]);
  assert.match(rows[1], /\[34m▁█/);
});

test("pictures: in pieces for Kitty graphics, or two pixels per cell", () => {
  const parts = kitty(Buffer.alloc(7000, 1), 7, "").match(/\x1b_G[^\x1b]*\x1b\\/g)!; // eslint-disable-line no-control-regex
  assert.equal(parts.length, 3);
  assert.match(parts[0], /a=T,f=100,t=d,i=7,p=1,C=1,q=2,m=1;/);
  assert.match(parts[2], /Gm=0;/);
  const bmp = Buffer.alloc(54 + 3 * 8); // 2 x 3, 24 bits, from the bottom up: blue, green, red
  bmp.write("BM"); bmp.writeUInt32LE(54, 10); bmp.writeInt32LE(2, 18); bmp.writeInt32LE(3, 22); bmp.writeUInt16LE(24, 28);
  [[255, 0, 0], [0, 255, 0], [0, 0, 255]].forEach((c, y) => { for (const x of [0, 1]) bmp.set(c, 54 + y * 8 + x * 3); });
  const art = blocks(bmp);
  assert.equal(art.cols, 2);
  assert.deepEqual(art.map(plain), ["▀▀", "▀▀"]);
  assert.ok(art[0].startsWith("\x1b[38;2;255;0;0;48;2;0;255;0m▀"));
  assert.ok(art[1].startsWith("\x1b[38;2;0;0;255;49m▀"));
  assert.throws(() => blocks(Buffer.alloc(60)));
});

test("keys, clicks and answers are told apart, even in pieces", () => {
  const events = (s: string) => parse(s).events;
  assert.deepEqual(events("\x1b[A\x1bOBj \x1b[6~\x03"), ["up", "down", "j", "space", "pagedown", "q"].map(key => ({ key })));
  assert.deepEqual(events("\x1b[<0;5;3M\x1b[<0;5;3m\x1b[<65;1;2M"), [{ click: true, x: 4, y: 2 }, { drop: true, x: 4, y: 2 }, { wheel: 1, x: 0, y: 1 }]);
  assert.deepEqual(events("\x1b[<32;6;3M\x1b[<35;7;3M\x1b[<2;5;3M"), [{ drag: true, x: 5, y: 2 }]);
  assert.deepEqual(events("\x1b[<16;5;3M\x1b[<36;6;3M\x1b[<8;6;3m\x1b[<69;1;2M").map(e => Object.keys(e)[0]), ["click", "drag", "drop", "wheel"]); // with Ctrl, Shift, Alt, Shift
  assert.deepEqual(events("\x1b[6;44;20t\x1b_Gi=1;OK\x1b\\\x1b[?62;22c"), [{ cell: { w: 20, h: 44 } }, { graphics: true }, { asked: true }]);
  assert.deepEqual(events("\x1b_Gi=1;ENOTSUPPORTED:no\x1b\\"), [{ graphics: false }]);
  assert.deepEqual(events("\x1b[1;5C\x1b[I"), []); // not ours
  const half = parse("j\x1b[<0;5");
  assert.deepEqual(half, { events: [{ key: "j" }], rest: "\x1b[<0;5" });
  assert.deepEqual(events(`${half.rest};3M`), [{ click: true, x: 4, y: 2 }]);
});

test("the manifest starts files that exist", () => {
  const toml = read(join(REPO, "herdr-plugin.toml")), commands = [...toml.matchAll(/^command = (\[.*\])$/gm)].map(m => JSON.parse(m[1]));
  assert.deepEqual(commands.map(c => c.slice(-2)), [["herdr-tui/run.sh", "open"], ["herdr-tui/run.ps1", "open"], ["herdr-tui/run.sh", "view"], ["herdr-tui/run.ps1", "view"]]);
  for (const command of commands) assert.ok(existsSync(join(REPO, command.at(-2))));
  for (const key of ["id", "name", "version", "min_herdr_version"]) assert.match(toml, new RegExp(`^${key} = ".+"$`, "m"));
});

test("run.sh passes over a Node.js that is too old or doesn't start", { skip: WINDOWS }, () => {
  const home = folder(), run = join(REPO, "herdr-tui/run.sh");
  write(join(home, "bin/node"), "#!/bin/sh\necho 'No version is set' >&2; exit 126\n", 0o755);
  write(join(home, ".asdf/installs/nodejs/18.0.0/bin/node"), "#!/bin/sh\nexit 1\n", 0o755);
  write(join(home, ".asdf/installs/nodejs/24.0.0/bin/node"), "#!/bin/sh\n[ \"$1\" = -e ] && exit 0\necho \"started $2\"\n", 0o755);
  const r = sh(run, ["open"], { env: { HOME: home, PATH: `${home}/bin:/usr/bin:/bin` } });
  // Homebrew's own comes first where there is one: then it is that which starts, and finds no Herdr.
  if (!existsSync("/opt/homebrew/bin/node") && !existsSync("/usr/local/bin/node")) assert.equal(r.out, "started open\n");
  else assert.doesNotMatch(r.err, /needs Node/);
});

test("the volume comes back as it was, also after muting", () => {
  for (const volume of [{ level: 100, muted: false }, { level: 1, muted: false }, { level: 60, muted: true }]) assert.deepEqual(volumeFrom(volumeText(volume)), volume);
  assert.equal(volumeText({ level: 50, muted: false }), "0.2500 50");
  assert.equal(volumeText({ level: 50, muted: true }), "0 50");
  assert.deepEqual(volumeFrom("0.5", { level: 7, muted: true }), { level: 7, muted: true });
  for (const text of ["", "loud", "0.5", "0.5 900", "-1 -1"]) assert.deepEqual(volumeFrom(text), { level: 100, muted: false }, text);
  assert.deepEqual(volumeAt(0, 70), { level: 70, muted: true });
  assert.deepEqual(volumeAt(33.4, 70), { level: 33, muted: false });
  assert.deepEqual(volumeStep({ level: 95, muted: false }, 10), { level: 100, muted: false });
  assert.deepEqual(volumeStep({ level: 10, muted: false }, -10), { level: 10, muted: true });
  assert.deepEqual(volumeStep({ level: 10, muted: true }, 10), { level: 10, muted: false });
  assert.deepEqual(volumeStep({ level: 10, muted: true }, -10), { level: 10, muted: true });
});

test("a path is typed as one word, and never as a line of its own", () => {
  assert.equal(typed("/p/plain-1.png", false), "/p/plain-1.png ");
  assert.equal(typed("/p/写真 (1)'s $x.png", false), "/p/写真\\ \\(1\\)\\'s\\ \\$x.png ");
  assert.equal(typed("C:\\p\\one.png", true), "C:\\p\\one.png ");
  assert.equal(typed("C:\\p q\\one.png", true), '"C:\\p q\\one.png" ');
  for (const odd of ["/p/a\nrm b.png", "/p/a\x1b[201~.png", "/p/a\rb.png"]) assert.equal(typed(odd, false), null);
  if (process.platform !== "win32") for (const path of ["/p/a b;c&d|e.png", "/p/#x `y` \"z\" \\w *?.png", "/p/{a,b} ~ ！é.png"])
    assert.equal(execFileSync("/bin/sh", ["-c", `printf %s ${typed(path, false)}`], { encoding: "utf8" }), path);
});

test("a file goes to the agent, and to the last terminal if there is none", () => {
  const pane = (id: string, agent: boolean) => ({ id, agent }), a = pane("a", true), b = pane("b", true), shell = pane("shell", false), isAgent = (p: { agent: boolean }) => p.agent;
  assert.equal(partner([a, b, shell], b, isAgent), b);
  assert.equal(partner([shell, a, b], shell, isAgent), a);
  assert.equal(partner([shell], shell, isAgent), shell);
  assert.equal(partner([], undefined, isAgent), null);
});

test("a picture is zoomed around a point, and moved up to its edges", () => {
  const own = { width: 1000, height: 500 }, box = { width: 400, height: 400 }, fitted = laid(own, box, FITTED);
  assert.deepEqual(fitted, { fit: 0.4, scale: 0.4, width: 400, height: 200, left: 0, top: 100 });
  const at = { x: 100, y: 150 }, look = zoomed(own, box, FITTED, 2, at), after = laid(own, box, look); // the picture's point 0.25, 0.25
  assert.ok(Math.abs(after.left + 0.25 * after.width - at.x) <= 1 && Math.abs(after.top + 0.25 * after.height - at.y) <= 1);
  const corner = laid(own, box, moved(own, box, look, { x: 9999, y: 9999 }));
  assert.deepEqual([corner.left, corner.top], [0, 0]);
  const other = moved(own, box, look, { x: -9999, y: -9999 }), end = laid(own, box, other);
  assert.deepEqual([end.left + end.width, end.top + end.height], [400, 400]);
  const back = laid(own, box, moved(own, box, other, { x: 10, y: 0 })); // it turns at once
  assert.equal(back.left, end.left + 10);
  assert.deepEqual(laid(own, box, zoomed(own, box, look, 0.2)), { fit: 0.4, scale: 0.2, width: 200, height: 100, left: 100, top: 150 });
  assert.equal(zoomed(own, box, look, 99).scale, 8);
  assert.equal(zoomed({ width: 100000, height: 10 }, box, FITTED, 0).scale, 0.004); // never smaller than it fits
  assert.deepEqual([nextScale(0.4, 1), nextScale(0.4, -1), nextScale(1, 1), nextScale(1, -1), nextScale(8, 1), nextScale(0.004, -1)], [0.5, 0.25, 1.5, 0.75, 8, 0.004]); // smaller never makes it larger
});

test("an agent is told which file a picture is, as it is called in its folder", () => {
  assert.equal(named("/work/art/one.png", "/work"), "(art/one.png) ");
  assert.equal(named("/work/art/one.png", "/work/ar"), "(/work/art/one.png) ");
  assert.equal(named("/work/one.JPG", null), "(/work/one.JPG) ");
  for (const file of ["/work/logo.svg", "/work/notes.md", "/work/song.wav"]) assert.equal(named(file, "/work"), null); // they stay paths
});

test("a part of a picture is found in its pixels, however it is seen", () => {
  const own = { width: 1000, height: 500 }, box = { width: 400, height: 400 }, size = [1000, 500];
  const at = (look: Look, x: number, y: number) => pointIn(own, box, look, { x, y });
  assert.deepEqual(edges([at(FITTED, 40, 120), at(FITTED, 200, 200)], size), [100, 50, 500, 250]);
  assert.deepEqual(edges([at(FITTED, 200, 200), at(FITTED, 40, 120)], size), [100, 50, 500, 250]);
  assert.deepEqual(edges([at(FITTED, -50, 0), at(FITTED, 999, 999)], size), [0, 0, 1000, 500]); // no further than the picture
  assert.deepEqual(edges([at({ scale: 2, x: 0.5, y: 0.5 }, 0, 0), at({ scale: 2, x: 0.5, y: 0.5 }, 400, 400)], size), [400, 150, 600, 350]);
  assert.deepEqual(edges([{ x: 1, y: 1 }, { x: 1, y: 1 }], size), [999, 499, 1000, 500]); // at least one pixel
  assert.deepEqual(edges([{ x: 0.1234, y: 0 }, { x: 0.1301, y: 0.0001 }], size), [123, 0, 131, 1]);
});

test("earlier versions are found, turned to, and left out once they are gone", async () => {
  const asked: string[] = [], shown: Shown = { key: "x-30-3", status: "ready", file: "c/x-30-3.png", w: 9, h: 9 };
  const media = async (...args: (string | number)[]) => { asked.push(args.join(" ")); return args[0] === "before" ? "10\tx-10-1.png\n20\tx-20-2.png\n" : ""; };
  await findVersions(media, "c", item("a.png", "image"), shown);
  assert.deepEqual([asked, shown.at, shown.before?.map(v => v.size)], [["before c x-30-3 png"], 2, [1, 2]]);
  const draw = async (file: string, name: string) => { if (file === "x-10-1.png") throw new Error("gone"); return { file: name, w: 1, h: 1 }; };
  await showVersion(shown, 1, draw);
  assert.deepEqual([shown.file, shown.w, shown.at], ["x-20-2.v", 1, 1]);
  await showVersion(shown, 0, draw); // that one is gone: the next is the first now
  assert.deepEqual([shown.file, shown.at, shown.before?.length], ["x-20-2.v", 0, 1]);
  await showVersion(shown, 5, draw);
  assert.deepEqual([shown.file, shown.w, shown.at], ["c/x-30-3.png", 9, 1]);
  await findVersions(media, "c", item("a.jpg", "image"), { key: "y-1-1", status: "ready", file: "c/y-1-1.png" }); // turned upright: the copy is made first
  assert.equal(asked[1], "stash c /p/a.jpg y-1-1");

  const broken: Shown = { key: "x-30-3", status: "error" }; // those before it can still be seen
  await findVersions(media, "c", item("a.png", "image"), broken);
  await showVersion(broken, 1, draw);
  assert.deepEqual([broken.file, broken.at], ["x-20-2.v", 1]);
  await showVersion(broken, 2, draw);
  assert.deepEqual([broken.file, versionShown(broken)], [undefined, null]);
});

test("pictures that are compared get as large as they can, and names that tell them apart", () => {
  const wide = (cell: { width: number; height: number }) => Math.min(cell.width, cell.height * 1.6), box = { width: 400, height: 900 };
  assert.deepEqual(tiled(2, box, 10, 20, wide), { columns: 1, cell: { width: 400, height: 425 }, size: 400 });
  assert.deepEqual(tiled(2, { width: 900, height: 300 }, 10, 20, wide), { columns: 2, cell: { width: 445, height: 280 }, size: 445 });
  assert.equal(tiled(4, { width: 900, height: 600 }, 10, 20, wide).columns, 2);
  assert.equal(tiled(3, { width: 2000, height: 300 }, 10, 20, wide).columns, 3);
  const old = { file: "x", mtime: 1, size: 1 }, name = (...picks: { path: string; version?: typeof old }[]) => captions(picks, "Now", (_path, v) => `Version ${v.mtime}`);
  assert.deepEqual(name({ path: "/p/a.png", version: old }, { path: "/p/a.png" }), ["Version 1", "Now"]);
  assert.deepEqual(name({ path: "/p/a.png", version: old }, { path: "/p/a.png", version: { ...old, file: "y", mtime: 2 } }), ["Version 1", "Version 2"]);
  assert.deepEqual(name({ path: "/p/a.png" }, { path: "/p/b.png" }), ["a.png", "b.png"]);
  assert.deepEqual(name({ path: "/p/x/a.png" }, { path: "/p/y/a.png" }), ["x/a.png", "y/a.png"]);
  assert.deepEqual(name({ path: "/p/v1/out/a.png" }, { path: "/p/v2/out/a.png" }, { path: "/p/b.png" }), ["v1/out/a.png", "v2/out/a.png", "b.png"]);
  assert.deepEqual(name({ path: "/p/a.png", version: old }, { path: "/p/a.png" }, { path: "/p/b.png" }), ["a.png · Version 1", "a.png · Now", "b.png"]);
});

test("a long name is broken into lines where it is shown in full, and nothing of it is lost", () => {
  const lines = (text: string) => { const out = folded(text); assert.equal(out.replaceAll("\n", ""), text.replaceAll("\n", "")); return out.split("\n"); };
  const n = (times: number, text = "x") => text.repeat(times);
  assert.deepEqual(lines(`${n(20)}-${n(35)}.png`), [`${n(20)}-${n(35)}.png`]); // it just fits
  assert.deepEqual(lines("com.example.game.MessageWindowKt.LongMessagePreview.component_W411dp_ja_WITH_BACKGROUND_COLOR_4279242776_reference.webp"),
    ["com.example.game.MessageWindowKt.LongMessagePreview.", "component_W411dp_ja_WITH_BACKGROUND_COLOR_4279242776_", "reference.webp"]);
  assert.deepEqual(lines(`a_${n(100)}`), [`a_${n(58)}`, n(42)]); // no line is left almost empty
  assert.deepEqual(lines("スクリーンショット 2027-01-02 19.33.00.png"), ["スクリーンショット 2027-01-02 19.33.00.png"]);
  assert.deepEqual(lines(n(50, "船")), [n(36, "船"), n(14, "船")]); // these are twice as wide
  assert.deepEqual(lines(`船${n(40, "か\u3099")}`).map(line => line.length), [35, 36, 10]); // a mark stays with its letter
  lines(`か${n(90, "\u3099")}`);
  lines("two\nlines 🐶.png");
  assert.equal(folded(""), "");
});

test("the earlier versions of all files are asked for at once", async () => {
  const item = (path: string) => ({ path, mtime: 30, size: 3, kind: "image" as const }), asked: string[] = [];
  const media = async (...args: (string | number)[]) => { asked.push(args.join(" ")); return "10\ta-10-1.png\n20\ta-20-2.png\n5\tc-5-9.png\n"; };
  const found = await versionsOf(media, "cache", [item("/p/a.png"), item("/p/b.heic"), item("/p/c.png")], i => `${i.path.at(3)}-30-3`);
  assert.deepEqual(asked, ["before cache a-30-3 png b-30-3 png c-30-3 png"]);
  assert.deepEqual(found, { "/p/a.png": [{ file: "a-10-1.png", mtime: 10, size: 1 }, { file: "a-20-2.png", mtime: 20, size: 2 }], "/p/c.png": [{ file: "c-5-9.png", mtime: 5, size: 9 }] });
});
