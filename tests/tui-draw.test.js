// What the TUI's pane draws, and how it reads keys, clicks and answers.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters as plain } from "node:util";
import { WORDS } from "../herdr-app/mods/showcase/common.js";
import { blocks, clean, cut, frame, kitty, read as parse, waveform, width, wrap } from "../herdr-tui/draw.js";
import { REPO, WINDOWS, folder, read, sh, write } from "./helpers.js";

const now = Math.floor(Date.now() / 1000);
const item = (path, kind, more) => ({ path: `/p/${path}`, kind, mtime: now - 7200, size: 2048, ...more });
const view = more => ({ lang: "en", words: WORDS.en, all: [], list: [], filter: "all", follow: true, status: "ready", root: "/p", item: null, shown: null, from: 0, scroll: 0, position: 0, playing: false, message: null, blocks: null, lines: () => [], ...more });
const only = (one, shown) => view({ all: [one], list: [one], item: one, shown: { status: "ready", ...shown } });

test("a pane is exactly as large as it is told, whatever is in it", () => {
  const many = Array.from({ length: 40 }, (_, i) => item(`some/folder/とても長い名前のファイル ${i} with a long name.png`, "image"));
  const views = [view(), view({ status: "loading" }), view({ status: "error" }), view({ lang: "ja", words: WORDS.ja }),
    only(many[0], { file: "x", w: 1600, h: 1000 }), only(many[0], { status: "loading" }), only(many[0], { status: "error" }),
    { ...view({ all: many, list: many, item: many[30], shown: { status: "ready", file: "x", w: 9, h: 9 } }) },
    only(item("a.wav", "sound"), { duration: 65, peaks: Array(72).fill(50) }), only(item("a.pdf", "doc"), { file: "x", w: 9, h: 9, page: 2, pages: 3 }),
    only(item("a.mp4", "video"), { file: "x", w: 9, h: 9, duration: 5 }), only(item("a.apk", "other"), {}),
    { ...only(item("a.md", "doc"), { text: "x", cut: true }), lines: n => wrap("日本語 and English ".repeat(90), n) }];
  for (const v of views) for (const [w, h] of [[24, 9], [31, 27], [42, 29], [80, 24], [200, 60], [10, 4]]) {
    const { rows, box } = frame({ ...v }, w, h);
    assert.equal(rows.length, h, `${w}x${h}`);
    for (const row of rows) assert.ok(width(plain(row)) <= w, `${w}x${h}: ${plain(row)}`);
    if (box) assert.ok(box.y + box.rows <= h && box.rows > 0);
  }
});

test("the list keeps the chosen file in sight, and says where it is", () => {
  const list = Array.from({ length: 40 }, (_, i) => item(`art/${i}.png`, "image"));
  const { rows, hits } = frame(view({ all: list, list, item: list[30], shown: { status: "loading" } }), 60, 30);
  const row = rows.findIndex(r => /^\x1b\[7m 30\.png {2}art +2 h ago/.test(r)); // eslint-disable-line no-control-regex
  assert.ok(row > 0);
  assert.deepEqual(hits.find(h => h.y === row), { y: row, x0: 0, x1: 60, act: "select", path: "/p/art/30.png" });
});

test("a click on the waveform or a tab does what is drawn there", () => {
  const sound = frame(only(item("a.wav", "sound"), { duration: 65, peaks: Array(72).fill(50) }), 90, 30);
  const wave = sound.hits.filter(h => h.act === "seek"), play = sound.hits.find(h => h.act === "play");
  assert.equal(wave.length, 8);
  assert.equal(wave[0].x1 - wave[0].x0, 72);
  assert.match(plain(sound.rows[play.y]), /▶ {2}0:00 \/ 1:05/);
  for (const hit of sound.hits.filter(h => h.y === 0)) assert.equal(plain(sound.rows[0]).slice(hit.x0, hit.x1).trim(), hit.act === "follow" ? "Latest" : WORDS.en[hit.id]);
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
  for (const [text, cells] of [["✅", 2], ["⭐⚡❌", 6], ["🟢", 2], ["❤️", 2], ["❤", 1], ["1️⃣", 2], ["🇯🇵", 2], ["é", 1], ["─▀⏸", 3]]) assert.equal(width(text), cells, text);
  assert.ok(wrap("✅❤️".repeat(50), 41).every(l => width(l) <= 41 && !l.startsWith("\ufe0f")));
  assert.equal(cut("✅✅✅", 5), "✅✅…");
  assert.equal(cut("日本語", 5), "日本…");
  assert.equal(cut("abc", 3), "abc");
  assert.deepEqual(wrap("日本語です\n\nhello big world", 9), ["日本語で", "す", "", "hello big", "world"]);
  assert.equal(wrap("x".repeat(25), 10).length, 3);
});

test("the waveform is colored up to the playhead", () => {
  const rows = waveform([0, 50, 100, 100], 4, 2, 0.5);
  assert.deepEqual(rows.map(plain), ["  ██", "▁███"]);
  assert.match(rows[1], /\[34m▁█/);
});

test("pictures: in pieces for Kitty graphics, or two pixels per cell", () => {
  const parts = kitty(Buffer.alloc(7000, 1), 7, "").match(/\x1b_G[^\x1b]*\x1b\\/g); // eslint-disable-line no-control-regex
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
  const events = s => parse(s).events;
  assert.deepEqual(events("\x1b[A\x1bOBj \x1b[6~\x03"), ["up", "down", "j", "space", "pagedown", "q"].map(key => ({ key })));
  assert.deepEqual(events("\x1b[<0;5;3M\x1b[<0;5;3m\x1b[<65;1;2M"), [{ click: true, x: 4, y: 2 }, { wheel: 1, x: 0, y: 1 }]);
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
