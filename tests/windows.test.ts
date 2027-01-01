// showcase.exe, which is to Windows what media.sh, show.sh and on-read.sh are to the others. It is
// made here first, as on the computer of whoever uses Showcase.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test as each, type TestContext } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type Env, REPO, WRITTEN, aiff, caf, copy, folder, keptWhileWritten, pdf, png, read, size, until, wav, worktrees, write, writeAt } from "./helpers.ts";

const win = process.platform === "win32", test = (name: string, run: (t: TestContext) => void | Promise<void>) => each(name, { skip: !win }, run);
const home = win ? folder() : "", app = join(home, "herdr app"), bin = join(app, "data/showcase/bin"), exe = join(bin, "showcase.exe");
const slashes = (path: string) => path.replaceAll("\\", "/");
const build = () => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", join(app, "mods/showcase/platform/windows/build.ps1"), bin], { encoding: "utf8" });
if (win) {
  copy("platform", join(app, "mods/showcase/platform"));
  const r = build();
  assert.equal(r.status, 0, r.stderr + r.stdout);
}
const media = (args: (string | number)[], more?: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string }) => { const r = spawnSync(exe, args.map(String), { encoding: "utf8", timeout: 60000, input: "", ...more }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const good = (...args: (string | number)[]) => { const r = media(args); assert.equal(r.code, 0, r.err); return r.out; };
const bad = (...args: (string | number)[]) => { const r = media(args); assert.notEqual(r.code, 0); return r.err; };
const aged = (path: string, minutes: number) => { const t = Date.now() / 1000 - minutes * 60; utimesSync(path, t, t); return path; };
const sample = (name: string) => join(REPO, "tests/samples", name);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("it is made once, and again when the source has changed", () => {
  const made = statSync(exe).mtimeMs, source = join(app, "mods/showcase/platform/windows/showcase.cs"), current = `=${source}`;
  assert.equal(build().status, 0);
  assert.equal(statSync(exe).mtimeMs, made);
  assert.equal(media([current, "language"]).code, 0);
  write(source, read(source) + "\n");
  assert.equal(media([current, "language"]).code, 9);
  assert.equal(media(["language"]).code, 0); // agents don't have to know
  assert.equal(build().status, 0);
  assert.equal(media([current, "language"]).code, 0);
  assert.equal(media([`=${copy("platform", join(home, "update"))}/windows/showcase.cs`, "language"]).code, 9); // the plugin moved
});

test("earlier copies of a picture are found again", () => {
  const dir = folder(), cache = `${slashes(dir)}/the cache`, src = join(dir, "a b.PNG"), key = (n: number) => `x1-${n}-5`;
  for (const [n, text] of [[100, "one.."], [200, "two.."], [300, "two.."], [400, "half."], [401, "three"], [500, "four."]] as const) { writeAt(src, text, n); good("stash", cache, src, key(n), join(dir, "gone.png"), "y-1-1"); }
  write(src, "changed since"); good("stash", cache, src, key(500)); // what is there stays
  assert.equal(read(join(cache, `${key(500)}.png`)), "four.");
  for (const other of ["x1-450-5.thumb.png", "x1-450-5.jpg", "x12-450-5.png", "x1-450-5.png.77", "ax1-450-5.png"]) write(join(cache, other), "other");
  // Not 200, which was only saved again, and not 400, which was only half written.
  assert.equal(good("before", cache, key(500), "png"), "100\tx1-100-5.png\n300\tx1-300-5.png\n401\tx1-401-5.png\n");
  assert.equal(good("before", cache, key(100), "png"), "");
  assert.equal(good("before", cache, key(501), "png"), "100\tx1-100-5.png\n300\tx1-300-5.png\n401\tx1-401-5.png\n");
  assert.equal(good("before", cache, key(502), "png").split("\n").at(-2), "500\tx1-500-5.png"); // the file as it is now has no copy
  assert.equal(good("before", join(dir, "no cache"), key(1), "png"), "");
  assert.equal(good("before", cache, "x9-1-1", "png", key(300), "png", key(100), "png"), "100\tx1-100-5.png\n"); // several files at once
  writeAt(src, Buffer.alloc(10000001), 600); good("stash", cache, src, "x1-600-10000001");
  assert.ok(!existsSync(join(cache, "x1-600-10000001.png")));
});

test("a file can be written again while it is read", async () => {
  const dir = folder(), cache = `${slashes(dir)}/the cache`, picture = png(3000, 3000), long = Buffer.concat([Buffer.from("<svg>"), Buffer.alloc(5000000, " ")]);
  const cases: [name: string, content: Buffer, args: (src: string) => string[]][] = [
    ["thumb.png", picture, src => ["thumb", src, `${cache}/t.png`, "160"]],
    ["full.png", picture, src => ["full", src, `${cache}/full`]],
    ["long.svg", long, src => ["full", src, `${cache}/long`]],
    ["stash.png", long, src => ["stash", cache, src, `x3-${Math.floor(Date.now() / 1000)}-${long.length}`]],
    ["page.pdf", Buffer.from(pdf(3)), src => ["page", src, `${cache}/p.png`, "2"]],
  ];
  const failed = new Set<string>();
  for (const [name, content, args] of cases) {
    const src = write(join(dir, name), content);
    let done = false;
    spawn(exe, args(src), { stdio: "ignore" }).on("exit", () => { done = true; });
    while (!done) {
      try { writeFileSync(src, content); } catch (e) { failed.add(`${name}: ${(e as NodeJS.ErrnoException).code}`); }
      await sleep(5);
    }
    good(...args(src)); // it may have been half written before
  }
  assert.deepEqual([...failed], []);
});

test("a copy keeps what it was, and only the newest stay", () => {
  const dir = folder(), cache = `${slashes(dir)}/the cache`, src = join(dir, "a.png"), made = (n: number, width: number, height: number) => `x1-${n}-${writeAt(src, png(width, height), n).size}`;
  const first = made(100, 30, 20);
  good("stash", cache, src, first);
  const second = made(200, 60, 40); // before anybody has looked again
  assert.equal(good("full", src, `${cache}/${first}`), `${first}.png 30 20\n`);
  assert.equal(good("full", src, `${cache}/${second}`), `${second}.png 60 40\n`);
  write(join(cache, `${first}.thumb.png`), "x");
  const keys = Array.from({ length: 12 }, (_, i) => { const key = made(202 + 2 * i, 202 + 2 * i, 40); good("stash", cache, src, key); return key; });
  assert.deepEqual(readdirSync(cache).sort(), keys.map(key => `${key}.png`));
});

test("a copy is never named after a file that was there before", () => {
  const dir = folder(), cache = `${slashes(dir)}/the cache`, src = join(dir, "a.png"), { size: now } = writeAt(src, png(60, 40), 200);
  good("stash", cache, src, "x1-100-5", src, `x1-200-${now + 1}`);
  assert.deepEqual(readdirSync(cache), []);
  assert.equal(good("full", src, `${cache}/x1-100-5`), `x1-200-${now}.png 60 40\n`);
  const { size: big } = writeAt(src, png(5000, 10), 300);
  assert.equal(good("full", src, `${cache}/x1-200-6`), `x1-300-${big}.s.png 5000 10\n`);
  assert.deepEqual(readdirSync(cache).sort(), [`x1-200-${now}.png`, `x1-300-${big}.s.png`]);
});

test("a picture that is written while it is shown is shown, and what is kept is what its name says", () => keptWhileWritten(exe, [], `${slashes(folder())}/the cache`));

test("which copies stay, and which are replaced", () => {
  const dir = folder(), cache = `${slashes(dir)}/the cache`, src = join(dir, "a.png"), names = () => readdirSync(cache).sort();
  const stashed = (n: number, width: number) => { const key = `x1-${n}-${writeAt(src, png(width, 20), n).size}`; good("stash", cache, src, key); return key; };
  const first = stashed(100, 100), last = Array.from({ length: 16 }, (_, i) => stashed(300 + 2 * i, 200)).at(-1)!; // saved again and again
  assert.equal(names().length, 12);
  assert.equal(good("before", cache, last, "png"), `100\t${first}.png\n`);
  for (let n = 400; n < 440; n += 2) stashed(n, n);
  const old = stashed(50, 439); // an old file was put back: its copy is needed now
  assert.equal(names().length, 12);
  assert.ok(names().includes(`${old}.png`));

  const key = () => { const { mtimeMs, size } = statSync(src); return `${cache}/x2-${Math.floor(mtimeMs / 1000)}-${size}`; };
  write(src, "<svg/>1"); utimesSync(src, 1.7e9, 1.7e9); write(join(dir, "b.svg"), "<svg/>1"); utimesSync(join(dir, "b.svg"), 1.7e9, 1.7e9);
  good("full", join(dir, "b.svg"), key());
  write(join(dir, "b.svg"), "<svg/>2"); utimesSync(join(dir, "b.svg"), 1.7e9, 1.7e9); // in the same second, and as long
  good("full", join(dir, "b.svg"), key());
  assert.equal(read(`${key()}.svg`), "<svg/>2");
});

test("root is the repository's folder, and never a whole home folder or disk", () => {
  const dir = folder(), sub = join(dir, "Repo/src/in");
  mkdirSync(sub, { recursive: true }); mkdirSync(join(dir, "Repo/.git"));
  assert.equal(good("root", sub.toLowerCase()), `${slashes(join(dir, "Repo"))}\ndeep\n`); // as it is on the disk
  assert.equal(good("root", process.env.USERPROFILE!).split("\n")[1], "shallow");
  assert.equal(good("root", "C:\\"), "C:/\nshallow\n");
  bad("root", join(dir, "gone"));
});

test("scan lists the newest files of each kind", () => {
  const dir = folder();
  for (let i = 0; i < 40; i++) aged(write(join(dir, `p${i}.png`), "abc"), i);
  for (const [name, age] of [["sub/a.PNG", 5.5], ["sub/s o ü 日本.mp3", 500], ["node_modules/x.png", 0], ["build/intermediates/x.png", 0], [".claude/worktrees/w/p0.png", 0], ["__MACOSX/b.png", 0], ["skip/x.png", 0], ["._p.png", 0], ["code.js", 0]] as const) aged(write(join(dir, name), "abc"), age);
  write(join(dir, "empty.png"), "");
  const lines = good("scan", dir, "deep", join(dir, "skip"), "png,jpg", "mp3,wav").trim().split("\n").map(l => l.split("\t"));
  assert.equal(lines.length, 31);
  assert.deepEqual(lines.slice(0, 3).map(l => l[2]), ["p0.png", "p1.png", "p2.png"].map(n => slashes(join(dir, n))));
  assert.equal(lines[6][2], slashes(join(dir, "sub/a.PNG")));
  assert.deepEqual([lines[30][1], lines[30][2]], ["3", slashes(join(dir, "sub/s o ü 日本.mp3"))]);
  const tree = join(dir, ".claude/worktrees/w"); // unless it is the project itself
  assert.equal(good("scan", tree, "deep", join(dir, "skip"), "png").trim().split("\t")[2], slashes(join(tree, "p0.png")));
  symlinkSync(dir, join(dir, "sub/again"), "junction");
  assert.equal(good("scan", dir, "deep", join(dir, "skip"), "mp3").trim().split("\n").length, 1);
  assert.equal(good("scan", dir, "shallow", join(dir, "skip"), "mp3"), "");
  assert.match(bad("scan", join(dir, "gone"), "deep", dir, "png"), /gone/);
});

test("of the other worktrees of a project only what was made there is listed", () => worktrees((dir, more) => {
  const r = media(["scan", dir, "deep", join(home, "none"), "png,svg", "wav"], { env: { ...process.env, ...more } });
  assert.equal(r.code, 0, r.err);
  return r.out;
}));

test("facts, locate and folder", () => {
  const dir = folder(), one = aged(write(join(dir, "Real/a b.txt"), "abc"), 10), line = `${Math.floor(statSync(one).mtimeMs / 1000)}\t3\t${slashes(one)}\n`;
  assert.equal(good("facts", one, join(dir, "gone.txt")), line);
  symlinkSync(join(dir, "Real"), join(dir, "way"), "junction");
  assert.equal(good("locate", join(dir, "way/a b.txt")), line);
  assert.equal(good("locate", join(dir, "gone/a.txt")), "");
  good("folder", one, join(dir, "Real"));
  bad("folder", one, join(dir, "gone"));
  symlinkSync(one, join(dir, "link.txt"));
  assert.deepEqual(good("facts", join(dir, "link.txt")).split("\t").slice(0, 2), line.split("\t").slice(0, 2));
});

test("pictures: a thumbnail, a copy to show, and an exact bitmap", () => {
  const dir = folder(), src = write(join(dir, "a b.png"), png(300, 200)), out = join(dir, "out/x");
  chmodSync(src, 0o444);
  for (let i = 0; i < 2; i++) assert.equal(good("full", src, out), "x.png 300 200\n");
  assert.deepEqual(readFileSync(`${out}.png`), readFileSync(src));
  good("thumb", src, join(dir, "out/t.png"), 160);
  assert.deepEqual(size(join(dir, "out/t.png")), [160, 107]);
  assert.equal(good("thumbs", 90, src, join(dir, "out/1.png"), join(dir, "gone.png"), join(dir, "out/2.png"), src, join(dir, "out/3.png")), "1\n0\n1\n");
  assert.deepEqual([size(join(dir, "out/3.png")), existsSync(join(dir, "out/2.png"))], [[90, 60], false]);
  good("full", write(join(dir, "big.png"), png(5000, 10)), join(dir, "out/big"));
  assert.deepEqual(size(join(dir, "out/big.s.png")), [4096, 8]);
  assert.equal(good("full", write(join(dir, "a.svg"), "<svg/>"), out), "x.svg 0 0\n");
  assert.match(bad("full", write(join(dir, "bad.png"), "x"), join(dir, "out/bad")), /not a readable image/);
  assert.ok(!existsSync(join(dir, "out/bad.png")));
  good("bitmap", src, join(dir, "out.bmp"), 30, 8);
  const bmp = readFileSync(join(dir, "out.bmp"));
  assert.deepEqual([bmp.toString("latin1", 0, 2), bmp.readInt32LE(18), bmp.readInt32LE(22), bmp.readUInt16LE(28), bmp.length], ["BM", 30, 8, 24, 54 + 92 * 8]);
  assert.ok(Math.abs(bmp[54 + 15 * 3] - 128) < 3);
});

test("a photo that was taken upright is shown upright", () => {
  const dir = folder(), flat = join(dir, "flat.jpg"), src = join(dir, "up.jpg");
  execFileSync("powershell.exe", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Drawing; $b = New-Object Drawing.Bitmap 400, 300; $b.Save('${flat}', [Drawing.Imaging.ImageFormat]::Jpeg)`]);
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex"), jpeg = readFileSync(flat);
  write(src, Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]));
  assert.equal(good("full", src, join(dir, "f")), "f.png 300 400\n");
  assert.deepEqual(size(join(dir, "f.png")), [300, 400]);
  good("thumb", src, join(dir, "t.png"), 200);
  assert.deepEqual(size(join(dir, "t.png")), [150, 200]);
  assert.equal(good("full", flat, join(dir, "g")), "g.jpg 400 300\n");
});

test("a format that Windows can't read here names what is missing", () => {
  const dir = folder(), r = media(["full", write(join(dir, "a.webp"), Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=", "base64")), join(dir, "out")]);
  if (r.code) assert.deepEqual([r.code, r.err], [3, "needs: Webp Image Extensions\n"]); else assert.equal(r.out, "out.webp 1 1\n");
});

test("a PDF, page by page", () => {
  const dir = folder(), src = write(join(dir, "a.pdf"), pdf(3)), out = join(dir, "out/p.png");
  assert.equal(good("page", src, out, 2), "1600 800 2 3\n");
  assert.deepEqual(size(out), [1600, 800]);
  assert.equal(good("page", src, out, 9), "1600 800 3 3\n");
  assert.match(bad("page", write(join(dir, "bad.pdf"), "x"), out, 1), /cannot read this PDF/);
  assert.equal(good("look", src, join(dir, "out/l.png"), 200), "200 100\n");
});

test("a video's picture, length and size, the right way up", () => {
  const dir = folder(), out = join(dir, "v.png");
  assert.match(good("look", sample("upright.mp4"), out, 80), /^4[56] 80 (2|1\.9\d*|2\.0\d*) 90 160\n$/);
  assert.equal(size(out)[1], 80);
  const start = Date.now();
  for (const name of ["a.mp4", "a.webm", "a.docx", "a.rtf", "a.html"]) bad("look", write(join(dir, name), "x".repeat(5000)), join(dir, `${name}.png`), 160);
  assert.ok(Date.now() - start < 15000);
});

test("Office files ask for LibreOffice, or are drawn", () => {
  const r = media(["look", write(join(folder(), "a.rtf"), "{\\rtf1 Hello}"), join(folder(), "a.png"), 300, 60]);
  if (r.code) assert.deepEqual([r.code, r.err], [3, "needs: LibreOffice\n"]); else assert.match(r.out, /^\d+ 300\n$/);
});

test("text in the encodings that turn up, cut between characters", () => {
  const dir = folder(), text = (content: string | Buffer) => good("text", write(join(dir, "a.csv"), content));
  assert.equal(text("日本,1\r\n"), "all\n日本,1\r\n");
  assert.equal(text(Buffer.from([0x93, 0xfa, 0x96, 0x7b])), "all\n日本");
  assert.equal(text(Buffer.from("\ufeff日本", "utf16le")), "all\n日本");
  assert.equal(text(Buffer.from("caf\u00e9", "latin1")), "all\ncafé");
  for (const [bytes, is] of WRITTEN) assert.equal(text(Buffer.from(bytes, "latin1")), `all\n${is}`);
  assert.equal(text(""), "all\n");
  assert.match(bad("text", write(join(dir, "b.txt"), "a\0b")), /not text/);
  const rows = text("日本,1\n".repeat(20000));
  assert.ok(rows.startsWith("cut\n") && rows.endsWith("日本,1\n") && Buffer.byteLength(rows) <= 65540);
  assert.match(text("あ".repeat(50000)), /^cut\nあ+$/);
  assert.match(text(Buffer.from("\ufeffa" + "😀".repeat(30000), "utf16le")), /^cut\na(😀)+$/u);
});

test("a sound's length and outline", () => {
  const dir = folder(), bars = (src: string) => { const [seconds, peaks = ""] = good("wave", src, 10).split("\n"); return [Number(seconds), peaks.trim().split(" ").map(Number)] as const; };
  const [seconds, peaks] = bars(write(join(dir, "a b.wav"), wav(2)));
  assert.equal(seconds, 2);
  assert.ok(peaks.length === 10 && peaks[1] < 3 && peaks[8] > 95, peaks.join(" "));
  const [length, others] = bars(sample("tone.m4a"));
  assert.ok(Math.abs(length - 2) < 0.4 && others[1] < 10 && others[8] > 90, `${length}: ${others}`);
  assert.match(bad("wave", write(join(dir, "bad.mp3"), "x"), 10), /not a readable sound/);
  for (const [name, content] of [["a.aiff", aiff(wav(2))], ["a.caf", caf(wav(2))]] as const) { // played from a copy
    const to = join(dir, `out/${name}.wav`);
    assert.equal(good("wave", write(join(dir, name), content), 10, to).split("\n")[0], "2");
    assert.deepEqual(readFileSync(to), wav(2), name);
    assert.match(bad("wave", write(join(dir, `bad ${name}`), content.subarray(0, 30)), 10, join(dir, "out/bad.wav")), /not a readable sound/);
  }
});

test("a player ends with its marker, by its pid, and with all others", async () => {
  const dir = folder(), src = write(join(dir, "quiet.wav"), wav(20)), marker = join(dir, "out/closed");
  const play = (to: string) => { const start = Date.now(), pid = Number(good("play", src, 1, to)); assert.ok(Date.now() - start < 5000, "it doesn't wait for the player"); return pid; };
  const one = play(marker), two = play(join(dir, "other"));
  await sleep(1500);
  const lives = [one, two].map(alive);
  good("stop", one, marker);
  assert.ok(await until(() => !alive(one), 3000));
  if (lives[1]) assert.ok(alive(two)); // it can't play without a sound device
  good("hush");
  assert.ok(await until(() => !alive(two), 3000));
  for (let i = 0; i < 5; i++) { // asked to stop as soon as it is known
    const pid = play(join(dir, "third"));
    good("stop", pid);
    assert.ok(!alive(pid));
  }
  good("play", src, 0, marker); // the view has closed
  assert.ok(await until(() => !readdirSync(join(bin, "players")).length, 5000));
  const other = spawn("powershell.exe", ["-NoProfile", "-Command", "Start-Sleep 20"]);
  good("stop", other.pid!);
  assert.ok(alive(other.pid!));
  other.kill();
});

test("the volume is kept in a file, which a player reads while it plays", async () => {
  const dir = folder(), file = join(dir, "new/volume"), src = write(join(dir, "quiet.wav"), wav(20)), text = () => good("setting", file).trim();
  assert.equal(text(), "");
  good("setting", file, "0.3600 60");
  assert.equal(text(), "0.3600 60");
  const player = spawn(exe, ["player", src, "1", join(dir, "closed"), file]);
  let said = "";
  player.stderr.on("data", d => { said += d; });
  for (const now of ["0 60", "", "loud", "7 7", "0.0100 10"]) { writeFileSync(file, now); assert.equal(text(), now); await sleep(150); }
  if (player.exitCode !== null) assert.match(said, /^SourceNotSupported/); // what it says without a sound device
  player.kill();
});

test("copy takes the path as Windows writes it", () => {
  good("copy", "C:/a b/日本.png");
  assert.equal(execFileSync("powershell.exe", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Clipboard"], { encoding: "utf8" }).trim(), "C:\\a b\\日本.png");
});

test("inbox and sweep", () => {
  const dir = folder(), box = join(dir, "open/tab"), old = write(join(dir, "cache/old.png"), "x");
  aged(old, 71 * 60);
  good("sweep", join(dir, "cache"), join(dir, "open"));
  assert.ok(existsSync(old));
  aged(old, 73 * 60);
  good("sweep", join(dir, "cache"), join(dir, "open"));
  assert.ok(!existsSync(old));
  assert.equal(good("inbox", box, "p 1"), "");
  assert.equal(read(`${box}.pane`), "p 1");
  aged(write(box, "C:/a.png\n"), 1);
  assert.equal(good("inbox", box, ""), `${Math.floor(statSync(box).mtimeMs / 1000)}\nC:/a.png\n`);
});

/** The same program at a place without spaces in its path. */
const copyShort = (file: string) => slashes(spawnSync("cmd.exe", ["/d", "/c", `for %I in ("${file.replaceAll("/", "\\")}") do @echo %~sI`], { encoding: "utf8", windowsVerbatimArguments: true }).stdout.trim());

// A stand-in for herdr-app: node, by way of a small program that gives it the arguments.
const HERDR = `const { appendFileSync, existsSync, writeFileSync } = require("fs"), [,, state, ...a] = process.argv, has = n => existsSync(state + "/" + n);
appendFileSync(state + "/log", a.join(" ") + "\\n");
if (has("down")) process.exit(1);
const what = a.slice(0, 2).join(" ");
if (what === "ls") console.log('{"spaces":[{"tabs":[{"id":"tab/1","terminals":[{"terminal":"t1","pane":"p1"}]},{"id":"tab/2","terminals":[{"terminal":"t2","pane":"p2"}]}]}]}');
if (what === "status") console.log('{"tab":"tab/1","focused_pane":"p1"}');
if (what === "do pane.split") { writeFileSync(state + "/open", ""); console.log('{ "ok": true, "pane": "p9" }'); }
if (what === "do pane.resize" && !has("open")) console.log("no pane p9");
if (what === "do showcase.wake") process.exit(1);`;
function herdr() {
  const dir = folder(), state = join(dir, "state"), script = write(join(dir, "herdr.js"), HERDR), stand = join(dir, "herdr-app.cmd");
  write(join(state, "log"), "");
  write(stand, `@"${process.execPath}" "${script}" "${state}" %*\r\n`);
  for (const name of ["a b.png", "c.mp3"]) write(join(dir, name), "x");
  const env = { ...process.env, SHOWCASE_HERDR: stand, HC_TERMINAL_ID: "t1" };
  return { dir, state, env, asked: (what: string) => read(join(state, "log")).split("\n").filter(l => l.startsWith(what)), given: (tab: string) => read(join(app, "data/showcase/open", tab)) };
}

test("show opens a pane beside the terminal, once", () => {
  const s = herdr(), path = slashes(join(s.dir, "a b.png")), show = (files: string[], env?: Env) => media(["show", ...files], { cwd: s.dir, env: { ...s.env, ...env } });
  assert.deepEqual(show(["a b.png"]), { code: 0, out: `shown in Showcase:\n${path}\n`, err: "" });
  assert.deepEqual([s.given("tab_1"), s.given("tab_1.pane")], [path + "\n", "p9"]);
  assert.match(s.asked("do pane.split")[0], /pane.*p1/);
  assert.equal(s.asked("do pane.focus").length, 1);
  assert.equal(show(["c.mp3", "a b.png"]).code, 0);
  assert.equal(s.given("tab_1"), `${slashes(join(s.dir, "c.mp3"))}\n${path}\n`);
  assert.equal(s.asked("do pane.split").length, 1);
  assert.equal(show(["a b.png"], { HC_TERMINAL_ID: "t2" }).code, 0);
  assert.equal(s.asked("do pane.focus").length, 1); // a hidden tab leaves the shown one alone
  assert.match(show(["gone.png"]).err, /no such file: gone\.png/);
  write(join(s.state, "down"), "");
  assert.match(show(["a b.png"]).err, /can't reach Herdr/);
});

test("on-read shows the pictures that agents look at", async () => {
  const s = herdr(), path = join(s.dir, "a b.png"), read1 = (input: unknown, env?: Env, ...args: string[]) => { const r = media(["on-read", ...args], { input: typeof input === "string" ? input : JSON.stringify(input), env: { ...s.env, ...env } }); assert.deepEqual([r.code, r.out, r.err], [0, "", ""]); };
  const antigravity = { conversationId: "c1", rootConversationId: "c1", cwd: s.dir, toolCall: { id: "1", name: "read_file", args: { Path: path } } };
  for (const input of [{ tool_name: "Bash", tool_input: { file_path: path } }, { tool_name: "Read", agent_id: "x", tool_input: { file_path: path } }, { tool_name: "Read", tool_input: { file_path: join(s.dir, "c.mp3") } }, { ...antigravity, conversationId: "c2" }, { toolCall: "read_file" }, "nonsense", ""]) read1(input);
  read1({ tool_name: "Read", tool_input: { file_path: path } }, { HC_TERMINAL_ID: "" });
  await sleep(1500);
  assert.deepEqual(s.asked("ls"), []);
  for (const input of [{ tool_name: "Read", tool_input: { file_path: path } }, { toolName: "view", toolArgs: JSON.stringify({ path: "a b.png" }), cwd: s.dir }, antigravity]) {
    write(join(s.state, "log"), "");
    read1(input);
    assert.ok(await until(() => s.asked("ls").length && s.given("tab_1") === slashes(path) + "\n"));
  }
});

test("agents get an answer from any shell, and their hooks are heard", async () => {
  const s = herdr(), cli = slashes(join(bin, "showcase-cli.exe")), path = join(s.dir, "a b.png"), input = JSON.stringify({ tool_name: "Read", tool_input: { file_path: path } });
  const shells = [["cmd.exe", "/d", "/s", "/c"], ["powershell.exe", "-NoProfile", "-Command"], ["pwsh.exe", "-NoProfile", "-Command"], ["C:/Program Files/Git/bin/bash.exe", "-c"]];
  for (const [shell, ...before] of shells) {
    // Unquoted, as it is in the README: a user's folder without spaces.
    const here = copyShort(cli), ask = (command: string, more?: { env?: Env; input?: string }) => spawnSync(shell, [...before, `${here} ${command}`], { cwd: s.dir, env: s.env, encoding: "utf8", ...more });
    const gone = ask("show gone.png");
    assert.match(gone.stderr + gone.stdout, /no such file: gone\.png/, shell);
    assert.notEqual(gone.status, 0, shell);
    write(join(s.state, "log"), "");
    ask("on-read", { input });
    assert.ok(await until(() => s.asked("ls").length), shell);
  }
});
