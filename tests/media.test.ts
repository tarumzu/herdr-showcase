// media.sh with the tools of the system the tests run on: macOS, or Linux with what README.md lists.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type Env, MOD, WRITTEN, aiff, caf, env, folder, keptWhileWritten, pdf, png, read, sh, size, until, wav, worktrees, write, writeAt } from "./helpers.ts";

const media = (...args: (string | number)[]) => sh(join(MOD, "media.sh"), args.map(String));
const good = (...args: (string | number)[]) => { const r = media(...args); assert.equal(r.code, 0, r.err); return r.out; };
const bad = (...args: (string | number)[]) => { const r = media(...args); assert.notEqual(r.code, 0); return r.err; };
const mac = process.platform === "darwin", convert = (src: string, to: string) => mac ? execFileSync("sips", ["-s", "format", to.split(".").pop()!, src, "--out", to]) : execFileSync("ffmpeg", ["-v", "error", "-i", src, to]);
const aged = (path: string, minutes: number) => { const t = Date.now() / 1000 - minutes * 60; utimesSync(path, t, t); };

test("root is the repository's folder, and never a whole home folder or disk", () => {
  const dir = folder(), inner = join(dir, "repo/src");
  mkdirSync(inner, { recursive: true });
  assert.equal(good("root", inner), `${inner}\ndeep\n`);
  execFileSync("git", ["init", "-q", join(dir, "repo")]);
  assert.equal(good("root", inner), `${join(dir, "repo")}\ndeep\n`);
  assert.match(good("root", process.env.HOME!), /\nshallow\n$/);
  assert.equal(good("root", "/"), "/\nshallow\n");
  bad("root", join(dir, "missing"));
});

test("scan lists the newest files of each kind", () => {
  const dir = folder(), skip = join(dir, "cache");
  const names = { "old.png": 30, "new one.PNG": 1, "deep/er/song.mp3": 10, "cache/copy.png": 0, "node_modules/x/logo.png": 0, ".git/x.png": 0, ".git/index": 0, "code.js": 0, "empty.png": 0,
    "app/build/intermediates/half.png": 0, "app/build/outputs/app.apk": 20,
    ".claude/worktrees/w/art/copy.png": 0, ".claude/worktrees/w/.git": 0, "worktrees/mine.apk": 25 };
  for (const [name, minutes] of Object.entries(names)) { const path = write(join(dir, name), name === "empty.png" ? "" : "abc"); aged(path, minutes); }
  const scan = (mode: string, ...kinds: string[]) => good("scan", dir, mode, skip, ...kinds).split("\n").filter(Boolean).map(l => l.split("\t"));
  const all = scan("deep", "png,jpg", "mp3");
  assert.deepEqual(all.map(f => f[2]), ["new one.PNG", "deep/er/song.mp3", "old.png"].map(f => join(dir, f)));
  assert.equal(all[0][1], "3");
  assert.deepEqual(scan("deep", "apk,zip").map(f => f[2]), ["app/build/outputs/app.apk", "worktrees/mine.apk"].map(f => join(dir, f)));
  const tree = join(dir, ".claude/worktrees/w"); // unless it is the project itself
  assert.deepEqual(good("scan", tree, "deep", skip, "png,jpg").trim().split("\t").at(-1), join(tree, "art/copy.png"));
  assert.deepEqual(scan("shallow", "png,jpg", "mp3").map(f => f[2]), ["new one.PNG", "old.png"].map(f => join(dir, f)));
  for (let i = 0; i < 35; i++) write(join(dir, `many/${i}.png`), "abc");
  const many = scan("deep", "png,jpg", "mp3");
  assert.equal(many.length, 31); // 30 pictures don't push out the one sound
  assert.ok(many.some(f => f[2].endsWith("song.mp3")));
});

test("of the other worktrees of a project only what was made there is listed", () => worktrees((dir, more) => {
  const r = sh(join(MOD, "media.sh"), ["scan", dir, "deep", "/none", "png,svg", "wav"], { env: more });
  assert.equal(r.code, 0, r.err);
  return r.out;
}));

test("pictures: a thumbnail, and a copy to show", () => {
  const dir = folder(), src = write(join(dir, "a b.png"), png(300, 200)), broken = write(join(dir, "broken.png"), "not a picture");
  good("thumb", src, join(dir, "out/t.png"), 60);
  assert.deepEqual(size(join(dir, "out/t.png")), [60, 40]);
  bad("thumb", broken, join(dir, "out/broken.png"), 60);

  assert.equal(good("full", src, join(dir, "out/f")), "f.png 300 200\n");
  assert.match(bad("full", broken, join(dir, "out/b")), /not a readable image/);
  assert.equal(good("full", write(join(dir, "v.svg"), "<svg/>"), join(dir, "out/v")), "v.svg 0 0\n");
  assert.equal(good("full", write(join(dir, "huge.png"), png(5000, 10)), join(dir, "out/h")), "h.s.png 5000 10\n");
  assert.equal(size(join(dir, "out/h.s.png"))[0], 4096);
  convert(src, join(dir, "c.tiff"));
  assert.equal(good("full", join(dir, "c.tiff"), join(dir, "out/c")), "c.png 300 200\n");
});

test("earlier copies of a picture are found again", () => {
  const dir = folder(), cache = join(dir, "the cache"), src = join(dir, "a b.PNG"), key = (n: number) => `x1-${n}-5`;
  for (const [n, text] of [[100, "one.."], [200, "two.."], [300, "two.."], [400, "half."], [401, "three"], [500, "four."]] as const) { writeAt(src, text, n); good("stash", cache, src, key(n), join(dir, "gone.png"), "y-1-1"); }
  write(src, "changed since"); good("stash", cache, src, key(500)); // what is there stays
  assert.equal(read(join(cache, `${key(500)}.png`)), "four.");
  for (const other of ["x1-450-5.thumb.png", "x1-450-5.jpg", "x12-450-5.png", "x1-450-5.png.77", "ax1-450-5.png"]) write(join(cache, other), "other");
  // Not 200, which was only saved again, and not 400, which was only half written.
  assert.equal(good("before", cache, key(500), "png"), "100\tx1-100-5.png\n300\tx1-300-5.png\n401\tx1-401-5.png\n");
  assert.equal(good("before", cache, key(300), "png"), "100\tx1-100-5.png\n");
  assert.equal(good("before", cache, key(100), "png"), "");
  assert.equal(good("before", cache, key(501), "png"), "100\tx1-100-5.png\n300\tx1-300-5.png\n401\tx1-401-5.png\n");
  assert.equal(good("before", cache, key(502), "png").split("\n").at(-2), "500\tx1-500-5.png"); // the file as it is now has no copy
  assert.equal(good("before", join(dir, "no cache"), key(1), "png"), "");
  assert.equal(good("before", cache, "x9-1-1", "png", key(300), "png", key(100), "png"), "100\tx1-100-5.png\n"); // several files at once
  writeAt(src, Buffer.alloc(10000001), 600); good("stash", cache, src, "x1-600-10000001");
  assert.ok(!existsSync(join(cache, "x1-600-10000001.png")));
  assert.ok(Date.now() - statSync(join(cache, `${key(100)}.png`)).mtimeMs < 60000); // or it would be swept at once
});

test("a copy keeps what it was, and only the newest stay", () => {
  const dir = folder(), cache = join(dir, "the cache"), src = join(dir, "a.png"), made = (n: number, width: number, height: number) => `x1-${n}-${writeAt(src, png(width, height), n).size}`;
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
  const dir = folder(), cache = join(dir, "the cache"), src = join(dir, "a.png"), { size: now } = writeAt(src, png(60, 40), 200);
  good("stash", cache, src, "x1-100-5", src, `x1-200-${now + 1}`);
  assert.deepEqual(readdirSync(cache), []);
  assert.equal(good("full", src, `${cache}/x1-100-5`), `x1-200-${now}.png 60 40\n`);
  const { size: big } = writeAt(src, png(5000, 10), 300);
  assert.equal(good("full", src, `${cache}/x1-200-6`), `x1-300-${big}.s.png 5000 10\n`);
  assert.deepEqual(readdirSync(cache).sort(), [`x1-200-${now}.png`, `x1-300-${big}.s.png`]);
});

test("a picture that is written while it is shown is shown, and what is kept is what its name says", () => keptWhileWritten("/bin/sh", [join(MOD, "media.sh")], join(folder(), "the cache")));

test("which copies stay, and which are replaced", () => {
  const dir = folder(), cache = join(dir, "the cache"), src = join(dir, "a.png"), names = () => readdirSync(cache).sort();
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

test("a picture that is locked in Finder can be shown", { skip: !mac }, () => {
  const dir = folder(), src = write(join(dir, "a.png"), png(30, 20));
  execFileSync("chflags", ["uchg", src]);
  try {
    assert.equal(good("full", src, join(dir, "out/f")), "f.png 30 20\n");
    assert.deepEqual(readdirSync(join(dir, "out")), ["f.png"]);
  } finally { execFileSync("chflags", ["-R", "nouchg", dir]); }
});

test("bitmap has exactly the size that is asked for", () => {
  const dir = folder(), out = join(dir, "out/a.bmp");
  good("bitmap", write(join(dir, "a.png"), png(300, 200)), out, 30, 8);
  const bmp = readFileSync(out);
  assert.equal(bmp.toString("latin1", 0, 2), "BM");
  assert.deepEqual([bmp.readInt32LE(18), Math.abs(bmp.readInt32LE(22))], [30, 8]);
  assert.ok(bmp.readUInt16LE(28) >= 24);
});

test("facts leaves out what is gone", () => {
  const dir = folder(), one = write(join(dir, "a b\t.txt"), "abc");
  aged(one, 1);
  assert.match(good("facts", one, join(dir, "gone")), new RegExp(`^\\d+\t3\t${one}\n$`));
  assert.equal(good("facts", join(dir, "gone")), "");
});

test("the language is the system's first", { skip: mac }, () => {
  const speaks = (env: Env) => sh(join(MOD, "media.sh"), ["language"], { env }).out;
  assert.equal(speaks({ LANG: "ja_JP.UTF-8" }), "ja\n");
  assert.equal(speaks({ LANG: "ja_JP.UTF-8", LC_ALL: "en_US.UTF-8" }), "en\n");
  assert.equal(speaks({ LANG: "C" }), "en\n");
});

test("a missing program is named", { skip: mac }, () => {
  const dir = folder(), src = write(join(dir, "a.png"), png(3, 2));
  execFileSync("sh", ["-c", 'mkdir "$1/bin" && for t in sh dirname uname mkdir tr awk basename mktemp rm; do ln -s "$(command -v $t)" "$1/bin/$t"; done', "sh", dir]);
  const r = sh(join(MOD, "media.sh"), ["full", src, join(dir, "out")], { env: { PATH: join(dir, "bin") } });
  assert.deepEqual([r.code, r.err], [3, "needs: ffmpeg\n"]);
});

test("look gives up on a file that never finishes", () => {
  const dir = folder(), pid = join(dir, "pid"), out = join(dir, "out.png");
  write(join(dir, "bin", mac ? "qlmanage" : "soffice"), `#!/bin/sh\necho $$ > '${pid}'\nexec sleep 30\n`, 0o755);
  const start = Date.now();
  const r = sh(join(MOD, "media.sh"), ["look", write(join(dir, "a.docx"), "PK\x03\x04"), out, "100", "1"], { env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin:/usr/sbin:/sbin` } });
  assert.notEqual(r.code, 0);
  assert.match(r.err, /can't draw this/);
  assert.ok(Date.now() - start < 8000);
  assert.throws(() => process.kill(Number(read(pid)), 0), { code: "ESRCH" });
  assert.ok(!existsSync(out));
});

test("look draws a web page on macOS, and leaves it to be read as text elsewhere", () => {
  const dir = folder();
  const page = write(join(dir, "a.html"), "<h1>Hello</h1>");
  if (!mac) return void bad("look", page, join(dir, "out.png"), 300);
  assert.match(good("look", page, join(dir, "out.png"), 300), /^\d+ \d+\n$/);
  assert.ok(Math.max(...size(join(dir, "out.png"))) <= 600);
});

test("look draws a video, and says how long it is", { skip: mac }, () => {
  const dir = folder(), src = join(dir, "a.mp4"), out = join(dir, "out/v.png");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x200:duration=3", src]);
  assert.match(good("look", src, out, 1600), /^320 200 3\.0* 320 200\n$/);
  assert.match(good("look", src, join(dir, "out/small.png"), 160), /^160 100 3\S* 320 200\n$/);
});

test("look draws an svg", () => {
  const dir = folder(), src = write(join(dir, "a.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>');
  const [w, h] = good("look", src, join(dir, "out.png"), 400).trim().split(" ").map(Number);
  assert.ok(w >= 40 && Math.max(w, h) <= 800, `${w}x${h}`);
});

test("text in the encodings that turn up", () => {
  const dir = folder(), text = (name: string, content: string | Buffer) => write(join(dir, name), content);
  assert.equal(good("text", text("a.md", "# こんにちは\n")), "all\n# こんにちは\n");
  assert.equal(good("text", text("b.txt", Buffer.from("\ufeffA\nB\n", "utf16le"))), "all\nA\nB\n");
  assert.equal(good("text", text("c.csv", Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x0a]))), "all\n日本\n"); // Shift_JIS
  for (const [bytes, is] of WRITTEN) assert.equal(good("text", text("d.csv", Buffer.from(bytes, "latin1"))), `all\n${is}`);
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
  for (const [name, content] of [["a.aiff", aiff(wav(2))], ["a.caf", caf(wav(2))]] as const) assert.equal(Number(good("wave", write(join(dir, name), content), 10).split("\n")[0]), 2, name);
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

test("a picture's name may look like a pattern", () => {
  const dir = folder(), src = write(join(dir, "50%done %03d.png"), png(300, 200));
  assert.equal(good("full", src, join(dir, "out/f")), "f.png 300 200\n");
  good("thumb", src, join(dir, "out/t.png"), 60);
  assert.deepEqual(size(join(dir, "out/t.png")), [60, 40]);
  good("bitmap", src, join(dir, "out/b.bmp"), 30, 8);
});

test("look draws the first page of a PDF, for the list", () => {
  const dir = folder(), out = join(dir, "out/p.png");
  good("look", write(join(dir, "a.pdf"), pdf(2)), out, 160);
  assert.ok(Math.max(...size(out)) <= 320 && size(out)[0] > size(out)[1], size(out).join("x"));
});

/** A lying JPEG with the camera's note that it was taken upright. */
function upright(path: string) {
  const flat = path.replace(/\.jpg$/, ".flat.jpg"), src = write(path.replace(/\.jpg$/, ".png"), png(400, 300));
  if (mac) execFileSync("sips", ["-s", "format", "jpeg", src, "--out", flat], { stdio: "ignore" });
  else execFileSync("ffmpeg", ["-v", "error", "-i", src, "-update", "1", flat]);
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex"), jpeg = readFileSync(flat);
  return write(path, Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]));
}
test("a photo that was taken upright is shown upright", () => {
  const dir = folder(), src = upright(join(dir, "up.jpg"));
  assert.equal(good("full", src, join(dir, "out/f")), "f.png 300 400\n");
  assert.deepEqual(size(join(dir, "out/f.png")), [300, 400]);
  good("thumb", src, join(dir, "out/t.png"), 200);
  assert.deepEqual(size(join(dir, "out/t.png")), [150, 200]);
});

test("a read-only picture can be shown again", () => {
  const dir = folder();
  for (const [name, content] of [["a.png", png(3, 2)], ["b.svg", "<svg/>"]] as const) {
    const src = write(join(dir, name), content, 0o444);
    assert.equal(good("full", src, join(dir, "out")), good("full", src, join(dir, "out")));
  }
});

test("scan leaves out what macOS and Office put beside a file", () => {
  const dir = folder();
  for (const name of ["a.png", "._a.png", "__MACOSX/b.png", "a.docx", "~$a.docx"]) write(join(dir, name), "abc");
  assert.deepEqual(good("scan", dir, "deep", join(dir, "none"), "png", "docx").split("\n").filter(Boolean).map(l => l.split("\t")[2]).sort(), ["a.docx", "a.png"].map(f => join(dir, f)));
});

test("scan says so if it may not look", { skip: process.getuid?.() === 0 }, () => {
  const dir = folder(), shut = join(dir, "shut");
  write(join(shut, "a.png"), "abc");
  chmodSync(shut, 0o311);
  const r = media("scan", shut, "deep", join(dir, "none"), "png");
  chmodSync(shut, 0o755);
  assert.equal(r.code, 1);
  assert.match(r.err, /shut.*denied/i);
});

test("the project's folder is found without git", () => {
  const dir = folder(), bin = join(dir, "bin"), PATH = `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`;
  write(join(bin, "git"), `#!/bin/sh\necho asked > '${join(dir, "asked")}'\nexit 1\n`, 0o755);
  write(join(dir, "repo/.git/HEAD"), "x"); write(join(dir, "tree/.git"), "gitdir: x"); // as in a worktree
  for (const repo of ["repo", "tree"]) {
    write(join(dir, repo, "src/in/a.txt"), "x");
    assert.equal(sh(join(MOD, "media.sh"), ["root", join(dir, repo, "src/in")], { env: { PATH } }).out, `${join(dir, repo)}\ndeep\n`);
  }
  assert.ok(!existsSync(join(dir, "asked")));
});

test("Homebrew's stat in PATH doesn't matter", { skip: !mac }, () => {
  const dir = folder(), src = write(join(dir, "a.png"), "abc");
  write(join(dir, "bin/stat"), "#!/bin/sh\nexit 1\n", 0o755);
  assert.match(sh(join(MOD, "media.sh"), ["facts", src], { env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin` } }).out, /\t3\t/);
});

test("a link has the time and size of its file, and a folder its real path", () => {
  const dir = folder(), file = write(join(dir, "real/a.png"), "abcde"), link = join(dir, "real/latest.png");
  aged(file, 60);
  symlinkSync("a.png", link);
  symlinkSync("real", join(dir, "way"));
  const [mtime, bytes] = good("facts", link).split("\t");
  assert.deepEqual([Number(mtime), bytes], [Math.floor(statSync(file).mtimeMs / 1000), "5"]);
  assert.equal(good("locate", join(dir, "way/latest.png")).trim().split("\t")[2], link);
  assert.equal(good("locate", join(dir, "none/a.png")), "");
});

test("folder tells a folder from a file", () => {
  const dir = folder(), file = write(join(dir, "sub/a.o"), "x");
  good("folder", file, join(dir, "sub"));
  bad("folder", file, join(dir, "gone"));
});

test("a damaged video or document doesn't take long", () => {
  const dir = folder(), start = Date.now();
  for (const name of ["a.mp4", "a.webm", "a.docx", "a.rtf"]) bad("look", write(join(dir, name), "x".repeat(5000)), join(dir, `out/${name}.png`), 160);
  assert.ok(Date.now() - start < 6000);
});

test("both channels are in a sound's outline", () => {
  const dir = folder(), n = 8000, sound = wav(2), src = Buffer.concat([sound.subarray(0, 44), Buffer.alloc(n * 4)]);
  src.writeUInt16LE(2, 22); src.writeUInt32LE(8000 * 4, 28); src.writeUInt16LE(4, 32);
  for (let i = 0; i < n; i++) src.writeInt16LE(Math.round(20000 * Math.sin(i / 3)), 44 + i * 4 + 2); // on the right only
  const peaks = good("wave", write(join(dir, "right.wav"), src), 10).split("\n")[1].trim().split(" ").map(Number);
  assert.ok(peaks.every(p => p > 80), peaks.join(" "));
});

test("long texts are cut between characters, in any encoding", () => {
  const dir = folder(), text = (name: string, content: string | Buffer) => good("text", write(join(dir, name), content));
  const line = text("line.txt", "あ".repeat(50000));
  assert.match(line, /^cut\nあ+$/);
  assert.ok(line.length > 20000);
  assert.match(text("wide.csv", Buffer.from("\ufeff" + "日本,1\r\n".repeat(20000), "utf16le")), /^cut\n(日本,1\r\n)+$/);
  assert.match(text("pair.txt", Buffer.from("\ufeffa" + "😀".repeat(30000), "utf16le")), /^cut\na(😀)+$/u);
  assert.match(text("sjis.csv", Buffer.concat([Buffer.from("a"), ...Array(50000).fill(Buffer.from([0x93, 0xfa]))])), /^cut\na日+$/);
});

test("a FLAC from a pipe has a length", { skip: mac }, () => {
  const dir = folder(), src = join(dir, "a.flac");
  write(src, execFileSync("ffmpeg", ["-v", "error", "-i", write(join(dir, "a.wav"), wav(2)), "-f", "flac", "-"]));
  assert.equal(Number(good("wave", src, 10).split("\n")[0]), 2);
});

test("what is missing is named when it is needed", { skip: mac }, () => {
  const dir = folder(), only = (name: string, ...programs: string[]) => {
    execFileSync("sh", ["-c", 'mkdir "$1"; d=$1; shift; for t in sh dirname uname mkdir tr awk basename mktemp rm ln mv "$@"; do ln -s "$(command -v $t)" "$d/$t"; done', "sh", join(dir, name), ...programs]);
    return { env: { PATH: join(dir, name) } };
  };
  assert.deepEqual(sh(join(MOD, "media.sh"), ["play", "a.wav", "0"], only("one")).err, "needs: ffplay\n");
  const moving = join(dir, "moving.webp");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=80x40:duration=1:rate=4", "-c:v", "libwebp_anim", moving]);
  const r = sh(join(MOD, "media.sh"), ["full", moving, join(dir, "out")], only("two", "ffmpeg", "ffprobe", "cp"));
  if (r.code) assert.deepEqual([r.code, r.err], [3, "needs: ImageMagick\n"]); else assert.equal(r.out, "out.webp 80 40\n"); // a newer ffmpeg reads it
});

/** One function of the Linux tools. These need nothing from Linux. */
const linux = (args: string[], more?: Parameters<typeof sh>[2]) => sh("-c", ['here=$1; shift; . "$here/platform/linux/tools.sh"; "$@"', "sh", MOD, ...args], more);

test("on Linux a drive isn't searched as a whole, but a project on it is", () => {
  const big = (dir: string) => linux(["too_big", dir]).code === 0;
  for (const dir of ["/", "/home", "/mnt/c", "/media/me", "/media/me/disk", "/run/media/me/disk", "/tmp"]) assert.ok(big(dir), dir);
  for (const dir of ["/home/me/app", "/mnt/c/app", "/media/me/disk/app", "/run/media/me/disk/work/app"]) assert.ok(!big(dir), dir);
});

test("copying on Wayland doesn't wait for what wl-copy leaves behind", () => {
  const dir = folder(), start = Date.now();
  write(join(dir, "wl-copy"), `#!/bin/sh\necho "$*" > '${join(dir, "copied")}'\nsleep 20 &\n`, 0o755);
  assert.equal(linux(["copy_text", "/a b"], { env: { WAYLAND_DISPLAY: "w", PATH: `${dir}:/usr/bin:/bin` } }).code, 0);
  assert.equal(read(join(dir, "copied")), "-- /a b\n");
  assert.ok(Date.now() - start < 5000);
});

test("on Linux a player that is stopped at once doesn't go on", async () => {
  const dir = folder(), pids = join(dir, "pids");
  write(join(dir, "ffplay"), `#!/bin/sh\necho $$ >> '${pids}'\nexec sleep 30\n`, 0o755);
  const script = 'i=0; while [ $i -lt 40 ]; do sh "$1" x 0 & p=$!; [ $((i % 4)) = 0 ] || sleep 0.0$((i % 10)); kill $p; wait $p; i=$((i + 1)); done';
  sh("-c", [script, "sh", join(MOD, "platform/linux/player.sh")], { env: { PATH: `${dir}:/usr/bin:/bin` } });
  const alive = () => read(pids).trim().split("\n").filter(Boolean).filter(p => { try { process.kill(Number(p), 0); return true; } catch { return false; } });
  assert.ok(await until(() => !alive().length, 2000), `still there: ${alive()}`);
});

test("on Linux a new volume is heard from where the sound is by now", async t => {
  const dir = folder(), log = join(dir, "log"), volume = write(join(dir, "volume"), "0.2500 50\n"), said = () => existsSync(log) ? read(log).trim().split("\n") : [];
  write(join(dir, "ffplay"), `#!/bin/sh\necho "$*" >> '${log}'\nexec sleep 30\n`, 0o755);
  const player = spawn("sh", [join(MOD, "platform/linux/player.sh"), "/a b.wav", "3", "", volume], { env: env({ PATH: `${dir}:/usr/bin:/bin` }) });
  t.after(() => player.kill());
  assert.ok(await until(() => said()[0]));
  assert.match(said()[0], /-af volume=0\.2500 -ss 3 file:\/a b\.wav$/);
  for (const text of ["", "0.", "loud", "2 9"]) { write(volume, text); await sleep(250); } // half written, or not by us
  assert.equal(said().length, 1);
  write(volume, "0 50\n");
  assert.ok(await until(() => said()[1]));
  assert.match(said()[1], /-af volume=0 -ss [3-6](\.\d+)? /);
  if (process.platform === "linux") assert.ok(Number(/-ss (\S+)/.exec(said()[1]!)![1]) > 3.8, said()[1]);
  await sleep(400);
  assert.equal(said().length, 2);
});

test("the volume is kept in a file", () => {
  const file = join(folder(), "new/volume");
  assert.equal(good("setting", file), "");
  assert.equal(good("setting", file, "0.3600 60"), "0.3600 60\n");
  assert.equal(good("setting", file), "0.3600 60\n");
});

test("anything else is a mistake", () => assert.equal(media("nope").code, 2));
