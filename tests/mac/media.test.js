// media.sh, with the tools that ship with macOS.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MOD, folder, pdf, png, read, sh, wav, write } from "../helpers.js";

const media = (...args) => sh(join(MOD, "media.sh"), args.map(String));
const good = (...args) => { const r = media(...args); assert.equal(r.code, 0, r.err); return r.out; };
const bad = (...args) => { const r = media(...args); assert.notEqual(r.code, 0); return r.err; };
const size = file => execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file], { encoding: "utf8" }).match(/: \d+/g).map(s => Number(s.slice(2)));
const aged = (path, minutes) => { const t = Date.now() / 1000 - minutes * 60; utimesSync(path, t, t); };

test("root is the repository's folder, and never a whole home folder or disk", () => {
  const dir = folder(), inner = join(dir, "repo/src");
  mkdirSync(inner, { recursive: true });
  assert.equal(good("root", inner), `${inner}\ndeep\n`);
  execFileSync("git", ["init", "-q", join(dir, "repo")]);
  assert.equal(good("root", inner), `${join(dir, "repo")}\ndeep\n`);
  assert.match(good("root", process.env.HOME), /\nshallow\n$/);
  assert.equal(good("root", "/"), "/\nshallow\n");
  bad("root", join(dir, "missing"));
});

test("scan lists the newest files of each kind", () => {
  const dir = folder(), skip = join(dir, "cache");
  const names = { "old.png": 30, "new one.PNG": 1, "deep/er/song.mp3": 10, "cache/copy.png": 0, "node_modules/x/logo.png": 0, ".git/x.png": 0, "code.js": 0, "empty.png": 0,
    "app/build/intermediates/half.png": 0, "app/build/outputs/app.apk": 20 };
  for (const [name, minutes] of Object.entries(names)) { const path = write(join(dir, name), name === "empty.png" ? "" : "abc"); aged(path, minutes); }
  const scan = (mode, ...kinds) => good("scan", dir, mode, skip, ...kinds).split("\n").filter(Boolean).map(l => l.split("\t"));
  const all = scan("deep", "png,jpg", "mp3");
  assert.deepEqual(all.map(f => f[2]), ["new one.PNG", "deep/er/song.mp3", "old.png"].map(f => join(dir, f)));
  assert.equal(all[0][1], "3");
  assert.deepEqual(scan("deep", "apk,zip").map(f => f[2]), [join(dir, "app/build/outputs/app.apk")]);
  assert.deepEqual(scan("shallow", "png,jpg", "mp3").map(f => f[2]), ["new one.PNG", "old.png"].map(f => join(dir, f)));
  for (let i = 0; i < 35; i++) write(join(dir, `many/${i}.png`), "abc");
  const many = scan("deep", "png,jpg", "mp3");
  assert.equal(many.length, 31); // 30 pictures don't push out the one sound
  assert.ok(many.some(f => f[2].endsWith("song.mp3")));
});

test("pictures: a thumbnail, and a copy to show", () => {
  const dir = folder(), src = write(join(dir, "a b.png"), png(300, 200)), broken = write(join(dir, "broken.png"), "not a picture");
  good("thumb", src, join(dir, "out/t.png"), 60);
  assert.deepEqual(size(join(dir, "out/t.png")), [60, 40]);
  bad("thumb", broken, join(dir, "out/broken.png"), 60);

  assert.equal(good("full", src, join(dir, "out/f")), "f.png 300 200\n");
  assert.match(bad("full", broken, join(dir, "out/b")), /not a readable image/);
  assert.equal(good("full", write(join(dir, "v.svg"), "<svg/>"), join(dir, "out/v")), "v.svg 0 0\n");
  assert.equal(good("full", write(join(dir, "huge.png"), png(5000, 10)), join(dir, "out/h")), "h.png 5000 10\n");
  assert.equal(size(join(dir, "out/h.png"))[0], 4096);
  execFileSync("sips", ["-s", "format", "tiff", src, "--out", join(dir, "c.tiff")]);
  assert.equal(good("full", join(dir, "c.tiff"), join(dir, "out/c")), "c.png 300 200\n");
});

test("look gives up on a file that Quick Look never finishes", () => {
  const dir = folder(), pid = join(dir, "pid"), out = join(dir, "out.png");
  write(join(dir, "bin/qlmanage"), `#!/bin/sh\necho $$ > '${pid}'\nexec sleep 30\n`, 0o755);
  const start = Date.now();
  const r = sh(join(MOD, "media.sh"), ["look", write(join(dir, "a.zip"), "x"), out, "100", "1"], { env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin:/usr/sbin:/sbin` } });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /can't draw this/);
  assert.ok(Date.now() - start < 8000);
  assert.throws(() => process.kill(Number(read(pid)), 0), { code: "ESRCH" });
  assert.ok(!existsSync(out));
});

test("look draws a document", () => {
  const dir = folder();
  assert.match(good("look", write(join(dir, "a.html"), "<h1>Hello</h1>"), join(dir, "out.png"), 300), /^\d+ \d+\n$/);
  assert.ok(Math.max(...size(join(dir, "out.png"))) <= 600);
});

test("text in the encodings that turn up", () => {
  const dir = folder(), text = (name, content) => write(join(dir, name), content);
  assert.equal(good("text", text("a.md", "# こんにちは\n")), "all\n# こんにちは\n");
  assert.equal(good("text", text("b.txt", Buffer.from("\ufeffA\nB\n", "utf16le"))), "all\nA\nB\n");
  assert.equal(good("text", text("c.csv", Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x0a]))), "all\n日本\n"); // Shift_JIS
  assert.equal(good("text", text("empty.txt", "")), "all\n");
  assert.match(bad("text", text("d.txt", Buffer.from([65, 0, 66, 1]))), /not text/);
  const long = good("text", text("long.txt", "あいうえお\n".repeat(9000)));
  assert.match(long, /^cut\nあいうえお\n/);
  assert.ok(Buffer.byteLength(long) <= 65536 + 4);
  assert.ok(long.endsWith("あいうえお\n"));
});

test("a sound's length and outline", () => {
  const dir = folder(), src = write(join(dir, "a.wav"), wav(2));
  const [seconds, peaks] = good("wave", src, 10).split("\n");
  assert.equal(Number(seconds), 2);
  const bars = peaks.trim().split(" ").map(Number);
  assert.equal(bars.length, 10);
  assert.ok(bars.slice(0, 4).every(b => b < 5), peaks);
  assert.ok(bars.slice(6).every(b => b > 90), peaks);
  good("wave", src, 10, join(dir, "out/copy.wav"));
  assert.ok(existsSync(join(dir, "out/copy.wav")));
  assert.match(bad("wave", write(join(dir, "b.mp3"), "no"), 10), /not a readable sound/);
});

test("a PDF, page by page", () => {
  const dir = folder(), src = write(join(dir, "a.pdf"), pdf(3)), out = join(dir, "out/p.png");
  const [w, h, page, pages] = good("page", src, out, 2).trim().split(" ").map(Number);
  assert.deepEqual([page, pages], [2, 3]);
  assert.ok(Math.abs(w / h - 2) < 0.02, `${w}x${h}`);
  assert.deepEqual(size(out), [w, h]);
  assert.match(good("page", src, out, 9), / 3 3\n$/); // past the end is the last one
  bad("page", write(join(dir, "b.pdf"), "no"), out, 1);
});

test("inbox gives what an agent left, and notes the pane", () => {
  const dir = folder(), box = join(dir, "tab");
  assert.equal(good("inbox", box, "p1"), "");
  assert.equal(read(box + ".pane"), "p1");
  write(box, "/a.png\n/b.png\n");
  assert.match(good("inbox", box, "p2"), /^\d+\n\/a\.png\n\/b\.png\n$/);
  assert.equal(read(box + ".pane"), "p2");
});

test("sweep makes the folders and drops copies older than two days", () => {
  const dir = folder(), old = write(join(dir, "cache/old.png"), "x"), fresh = write(join(dir, "cache/new.png"), "x");
  aged(old, 4 * 24 * 60);
  good("sweep", join(dir, "cache"), join(dir, "open"));
  assert.deepEqual([existsSync(old), existsSync(fresh), existsSync(join(dir, "open"))], [false, true, true]);
});

test("anything else is a mistake", () => assert.equal(media("nope").code, 2));
