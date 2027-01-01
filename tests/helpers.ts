import assert from "node:assert/strict";
import { execFile, execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

export const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
export const MOD = join(REPO, "herdr-app/mods/showcase"), WINDOWS = process.platform === "win32";

/** A folder of its own, gone after the tests of the file. */
export function folder() {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "showcase test ")));
  after(async () => { // Windows doesn't delete what a program that is just ending still has open
    for (let tries = 0; ; tries++) try { return rmSync(dir, { recursive: true, force: true }); } catch (error) { if (tries > 50) throw error; await sleep(100); }
  });
  return dir;
}

/** The program that Windows makes when it is first needed. Once is enough for the tests of a file: ask for it outside
 *  of them, as a folder goes with the test that it was made in. */
export function madeForWindows() {
  const bin = join(folder(), "bin");
  execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(MOD, "platform/windows/build.ps1"), bin]);
  return bin;
}

export type Env = Record<string, string | undefined>;

export function write(path: string, content: string | Buffer, mode?: number) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  if (mode) chmodSync(path, mode);
  return path;
}

export const copy = (name: string, to: string) => { mkdirSync(dirname(to), { recursive: true }); cpSync(join(MOD, name), to, { recursive: true }); return to; };
export const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");

/** Texts as Excel writes them on Western and on Japanese systems, and what they say. */
export const WRITTEN: [bytes: string, text: string][] = [
  ["M\xe4rz;\xd6l", "März;Öl"], ["g\xe9n\xe9ration, \xe9l\xe9ments", "génération, éléments"], ["it\x92s \x93fine\x94", "it’s “fine”"], ["Stra\xdfe 5 \x80", "Straße 5 €"],
  ["\x82\xa0,1", "あ,1"], ["\x83e\x83X\x83g", "テスト"], ["\x8e\x81\x96\xbc,\x8fZ\x8f\x8a", "氏名,住所"], ["\xcc\xd8\xba\xd0", "ﾌﾘｺﾐ"],
];

/** Only what is given: whoever runs the tests may be in Herdr, or an agent. */
export const env = (more?: Env): Env => WINDOWS ? { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(HC|HERDR|CLAUDE)/.test(name))), ...more } : ({ PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: process.env.HOME, TMPDIR: tmpdir(), LANG: "en_US.UTF-8", ...more });

export function sh(script: string, args: (string | number)[] = [], { input = "", ...more }: { input?: string; cwd?: string; env?: Env } = {}) {
  const r = spawnSync("/bin/sh", [script, ...args.map(String)], { input, cwd: more.cwd, env: env(more.env), encoding: "utf8", timeout: 60000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/** Runs a line of shell without any terminal, and not as a child of this process. */
export function detached(line: string, more?: Env) {
  spawn("/bin/sh", ["-c", `(${line}) </dev/null >/dev/null 2>&1 &`], { detached: true, stdio: "ignore", env: env(more) }).unref();
}

export async function until<T>(check: () => T, ms = 30000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = check(); if (v) return v; }
  return check();
}

/** Writes a file as if at that second. */
export function writeAt(path: string, content: string | Buffer, second: number) { utimesSync(write(path, content), second, second); return statSync(path); }

/** Shows and keeps a picture that is written again and again meanwhile: whatever is kept has to be what its name says. */
export async function keptWhileWritten(program: string, before: string[], cache: string) {
  const dir = folder(), written = new Map<string, Buffer>(), shown: Promise<string>[] = [], stashed: Promise<string>[] = [];
  const ask = (...args: string[]) => new Promise<string>((done, fail) => {
    execFile(program, [...before, ...args], { env: env(), encoding: "utf8" }, (error, out) => { if (error) fail(error); else done(out); });
  });
  for (const [name, picture] of [["small", (n: number) => png(n, 20)], ["large", (n: number) => png(5000, n)]] as const) {
    const src = join(dir, `${name}.png`);
    for (let n = 100, end = Date.now() + 800; Date.now() < end; n++) {
      const content = Buffer.concat([picture(n), Buffer.alloc(n * 100)]); // each has a length of its own
      written.set(`${name} ${content.length}`, content);
      writeFileSync(src, content);
      if (n < 104) shown.push(ask("full", src, `${cache}/${name}-1-1`));
      if (n < 110) stashed.push(ask("stash", cache, src, `${name}-${Math.floor(statSync(src).mtimeMs / 1000)}-${content.length}`));
      await sleep(n % 4 ? 15 : 150);
    }
  }
  await Promise.all(stashed);
  for (const said of await Promise.all(shown)) {
    const [, file = "", name, long, drawn, w, h] = said.match(/^((\w+)-\d+-(\d+)(\.s)?\.png) (\d+) (\d+)\n$/) ?? [], content = written.get(`${name} ${long}`);
    assert.ok(content, said);
    assert.deepEqual([Number(w), Number(h)], [content.readUInt32BE(16), content.readUInt32BE(20)]);
    if (drawn) assert.deepEqual(size(join(cache, file)), [4096, Math.round(Number(h) * 4096 / 5000)]);
  }
  // One that is never left alone is shown as well. If it was never the same for long enough, it isn't kept as a version.
  for (const [name, w, h] of [["plot", 50, 20], ["render", 5000, 20]] as const) {
    let said = "";
    const src = join(dir, `${name}.png`), all = readdirSync(cache).length;
    write(src, png(w, h));
    void ask("full", src, `${cache}/${name}-1-1`).then(out => { said = out; }, (error: Error) => { said = error.message; });
    for (let n = 0; !said; n++) {
      const content = Buffer.concat([png(w, h), Buffer.alloc(n)]);
      written.set(`${name} ${content.length}`, content);
      try { renameSync(write(`${src}.part`, content), src); } catch (e) { if (!WINDOWS) throw e; } // not while it is read there
      await sleep(5);
    }
    assert.match(said, new RegExp(`^${name}-(1-1\\.now|\\d{9,}-\\d+)${w > 4096 ? "\\.s" : ""}\\.png ${w} ${h}\n$`));
    assert.equal(readdirSync(cache).length, all + 1);
  }
  // One that is only begun: it is empty until there is something to write.
  const src = write(join(dir, "begun.png"), ""), begun = ask("full", src, `${cache}/begun-1-1`), content = png(30, 20);
  written.set(`begun ${content.length}`, content);
  await sleep(500);
  writeFileSync(src, content);
  assert.match(await begun, /^begun-\d{9,}-\d+\.png 30 20\n$/);
  const kept = readdirSync(cache).flatMap(file => { const [, name, long] = file.match(/^(\w+)-\d+-(\d+)\.png$/) ?? []; return name ? [{ file, content: written.get(`${name} ${long}`) }] : []; });
  assert.ok(kept.length);
  for (const { file, content } of kept) assert.ok(content?.equals(readFileSync(join(cache, file))), `${file} isn't what it says`);
}

/** Looks for pictures in projects with worktrees: of those, wherever a tool keeps them, only what was made there is listed. */
export function worktrees(scan: (dir: string) => string) {
  const dir = folder(), vars = env({ GIT_CONFIG_GLOBAL: join(dir, "none"), GIT_CONFIG_NOSYSTEM: "1" }), now = Math.floor(Date.now() / 1000);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd, env: vars, stdio: "pipe" });
  const listed = (from: string) => scan(from).split("\n").filter(Boolean).map(line => line.split("\t")[2]!);
  const sees = (from: string, ...names: string[]) => assert.deepEqual(listed(from).sort(), names.map(name => join(from, name).replaceAll("\\", "/")).sort());
  const own = "art/one.png"; // it is in every worktree as well
  const project = (name: string) => {
    const at = join(dir, name);
    write(join(at, own), "abc");
    git(at, "init", "-q"); git(at, "add", "."); git(at, "commit", "-q", "-m", "a");
    return at;
  };
  let count = 0; // every other one leads back by a relative path
  const tree = (from: string, at: string, second = 0) => {
    git(from, "-c", `worktree.useRelativePaths=${count++ % 2 === 1}`, "worktree", "add", "-q", "-b", `b${count}`, at);
    utimesSync(join(from, at, ".git"), now + second, now + second);
    return join(from, at);
  };

  const repo = project("Repo [1]"), other = project("other"), lib = "lib/other/art/one.png";
  const trees = [".claude/worktrees/a", ".gemini/antigravity/worktrees/b", ".worktrees/c", ".wt/d e", "worktrees/f", "in [x]/g", "a/b/c/d/deep", "../outside"];
  for (const at of trees) tree(repo, at);
  for (const at of trees) writeAt(join(repo, at, "checked/out.png"), "abcde", now); // the project doesn't have all that is in a branch
  sees(repo, own);
  const mine = ["docs/worktrees/mine.png", "in x/g/mine.png", "sub/part.png"]; // these only look like one
  for (const name of mine) write(join(repo, name), "abc");
  write(join(repo, "sub/.git"), "gitdir: ../.git/modules/sub\n"); // a submodule
  git(other, "-c", "worktree.useRelativePaths=true", "worktree", "add", "-q", "-b", "o", join(repo, "lib/other")); // of a project that isn't here
  write(join(repo, ".any/worktrees/left/over.png"), "abc"); // of one that was removed
  sees(repo, own, ...mine, lib);
  const typed = join(dir, "repo [1]"); // the same on most disks of a Mac or PC
  if (existsSync(typed)) sees(typed, own, ...mine, lib);

  const made = trees.slice(0, -1).map((at, i) => `${at}/new/${i}.png`);
  for (const name of made) writeAt(join(repo, name), "abcd", now + 90);
  made.push(`${trees[0]}/docs/worktrees/plain.png`); // a folder that is only called so
  writeAt(join(repo, made.at(-1)!), "abcdefg", now + 90);
  writeAt(join(repo, trees[0]!, ".any/worktrees/left/over.png"), "abcdefgh", now + 90); // of one in the worktree
  writeAt(join(repo, trees[1]!, own), "changed", now + 90);
  writeAt(join(repo, trees[3]!, own), "abc", now + 90); // written again, but the project has the same
  writeAt(join(repo, trees[4]!, "copy/mine.png"), "abc", now + 90); // here it is in another folder
  writeAt(join(repo, trees[5]!, "copy/0.png"), "abcd", now + 80); // and here in a newer worktree
  const one = join(repo, trees[4]!), inner = tree(one, "made/here", 85), old = tree(one, "made/before", -100); // in another one
  writeAt(join(inner, "checked/out too.png"), "abcde", now + 90);
  writeAt(join(old, "old.png"), "abcdef", now - 50);
  sees(repo, own, ...mine, lib, ...made, `${trees[1]}/${own}`, "worktrees/f/made/before/old.png");
  for (let i = 0; i < 12; i++) writeAt(join(repo, trees[0]!, `many/${i}.png`), "x".repeat(9 + i), now + 100 + i);
  sees(repo, own, ...mine, lib, ...Array.from({ length: 10 }, (_, i) => `${trees[0]}/many/${i + 2}.png`)); // not too many
  git(one, "worktree", "remove", "--force", old);
  for (let i = 0; i < 31; i++) writeAt(join(repo, `own/${i}.png`), "abc", now + (i < 29 ? 200 : 50) + i);
  const all = listed(repo); // but they take no place of the project's own, and come up as long as they are newer
  assert.equal(all.length, 40);
  assert.equal(all.filter(file => file.includes("/own/")).length, 30);
  for (let i = 0; i < 31; i++) writeAt(join(repo, `own/${i}.png`), "abc", now + 200 + i);
  assert.ok(listed(repo).every(file => file.includes("/own/")));

  sees(one, own, "checked/out.png", "new/4.png", "copy/mine.png");
  rmSync(join(inner, ".git")); // no longer a worktree
  sees(one, own, "checked/out.png", "new/4.png", "copy/mine.png", "made/here/art/one.png", "made/here/checked/out too.png");
  write(join(dir, ".hidden/venv/worktrees/mine.png"), "abc"); // the project's own place and name don't count
  sees(join(dir, ".hidden/venv"), "worktrees/mine.png");

  // Two of these can be as long and not the same. Then the newer one counts.
  const notes = project("notes"), there = tree(notes, ".claude/worktrees/n"), at = (name: string, second: number) => { for (const text of ["svg", "wav"]) writeAt(join(name, `a.${text}`), "red", now + second); };
  at(notes, 50); at(there, 40); // a checkout that takes long
  sees(notes, own, "a.svg", "a.wav");
  at(there, 55); // still
  sees(notes, own, "a.svg", "a.wav");
  at(there, 90);
  sees(notes, own, "a.svg", "a.wav", ".claude/worktrees/n/a.svg", ".claude/worktrees/n/a.wav");
  at(notes, 90); // now the project has it
  sees(notes, own, "a.svg", "a.wav");

  const app = project("several/app"); // a folder of projects
  for (const at of [".claude/worktrees/x", "trees/y", "../app-z"]) writeAt(join(tree(app, at), "new.png"), "x".repeat(count), now + 90);
  const bare = (at: string) => { git(dir, "clone", "-q", "--bare", other, join(at, ".bare")); write(join(at, ".git"), "gitdir: ./.bare\n"); tree(at, "main"); tree(at, ".claude/worktrees/h"); return at; };
  writeAt(join(bare(join(dir, "several/hub")), ".claude/worktrees/h/new.png"), "x", now + 90);
  sees(join(dir, "several"), "app/art/one.png", "app/.claude/worktrees/x/new.png", "app/trees/y/new.png", "app-z/new.png", "hub/main/art/one.png", "hub/.claude/worktrees/h/new.png");

  const hub = bare(join(dir, "hub")); // a folder that is there to hold them
  sees(hub, "main/art/one.png", ".claude/worktrees/h/art/one.png");
  tree(join(hub, "main"), "wt/n");
  sees(join(hub, "main"), own);
  const later = project("later");
  tree(later, ".wt/m");
  git(later, "config", "core.bare", "true");
  rmSync(join(later, "art"), { recursive: true });
  sees(later, ".wt/m/art/one.png");
}

/** The width and height that a PNG says it has. */
export const size = (file: string) => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

export function png(width: number, height: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 0, 0, 0, 0], 8); // 8-bit gray
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.alloc((width + 1) * height, 128).map((v, i) => (i % (width + 1) ? v : 0)))), chunk("IEND", Buffer.alloc(0))]);
}

/** Silent in the first half, a tone in the second. */
export function wav(seconds: number, rate = 8000) {
  const n = seconds * rate, out = Buffer.alloc(44 + n * 2);
  out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVEfmt ", 8); out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(n * 2, 40);
  for (let i = n / 2; i < n; i++) out.writeInt16LE(Math.round(20000 * Math.sin(i / 3)), 44 + i * 2);
  return out;
}

export function pdf(pages: number) {
  const ids = Array.from({ length: pages }, (_, i) => i + 3);
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${ids.map(i => `${i} 0 R`).join(" ")}] >>`,
    ...ids.map(() => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] >>")];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const table = out.length;
  return `${out}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}

/** The same sound in the other two formats that keep it as it is. */
export function aiff(wave: Buffer) {
  const data = Buffer.from(wave.subarray(44)).swap16(), out = Buffer.alloc(54), rate = wave.readUInt32LE(24);
  out.write("FORM", 0); out.writeUInt32BE(46 + data.length, 4); out.write("AIFFCOMM", 8); out.writeUInt32BE(18, 16);
  out.writeUInt16BE(1, 20); out.writeUInt32BE(data.length / 2, 22); out.writeUInt16BE(16, 26);
  const top = Math.floor(Math.log2(rate)); // as a number of 80 bits
  out.writeUInt16BE(16383 + top, 28); out.writeBigUInt64BE(BigInt(rate) << BigInt(63 - top), 30);
  out.write("SSND", 38); out.writeUInt32BE(8 + data.length, 42);
  return Buffer.concat([out, data]);
}
export function caf(wave: Buffer) {
  const out = Buffer.alloc(68);
  out.write("caff", 0); out.writeUInt16BE(1, 4); out.write("desc", 8); out.writeBigInt64BE(32n, 12);
  out.writeDoubleBE(wave.readUInt32LE(24), 20); out.write("lpcm", 28);
  [2, 2, 1, 1, 16].forEach((n, i) => out.writeUInt32BE(n, 32 + i * 4)); // little-endian, bytes and frames per packet, channels, bits
  out.write("data", 52); out.writeBigInt64BE(-1n, 56);
  return Buffer.concat([out, wave.subarray(44)]);
}
