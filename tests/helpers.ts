import assert from "node:assert/strict";
import { execFile, execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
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
export function worktrees(scan: (dir: string, more?: Env) => string) {
  const dir = folder(), now = Math.floor(Date.now() / 1000);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd, stdio: "pipe", encoding: "utf8", env: env({ GIT_CONFIG_GLOBAL: join(dir, "none"), GIT_CONFIG_NOSYSTEM: "1" }),
  }).trim();
  let around: Env | undefined; // what the scan finds in its environment
  let busy = false; // whether the last one left something out that Git may just be writing
  const listed = (from: string) => {
    const lines = scan(from, around).split("\n").filter(Boolean);
    busy = lines.at(-1) === "busy" && Boolean(lines.pop());
    return lines.map(line => line.split("\t")[2]!);
  };
  const sees = (from: string, ...names: string[]) => assert.deepEqual(listed(from).sort(), names.map(name => join(from, name).replaceAll("\\", "/")).sort());
  const made = (file: string, text: string, second = 90) => writeAt(file, text, now + second);
  const typed = (at: string) => existsSync(at); // in other upper and lower case, which most disks of a Mac or PC take
  const commit = (at: string, ...args: string[]) => { git(at, "add", "."); git(at, "commit", "-q", "-m", "a", ...args); };
  const own = "art/one.png", out = "checked/out.PNG"; // both are in every worktree, and the project has one of them
  const branch = (at: string, name: string, files: Record<string, string>) => {
    git(at, "checkout", "-q", "-b", name);
    for (const [file, text] of Object.entries(files)) write(join(at, file), text);
    commit(at);
    git(at, "checkout", "-q", "-");
  };
  const project = (name: string, ...args: string[]) => {
    const at = join(dir, name);
    write(join(at, own), "abc");
    git(at, "init", "-q", ...args);
    commit(at);
    branch(at, "next", { [out]: "abcde" });
    return at;
  };
  let count = 0; // every other one leads back by a relative path
  const tree = (from: string, at: string, start = "next") => {
    git(from, "-c", `worktree.useRelativePaths=${count++ % 2 === 1}`, "worktree", "add", "-q", "-b", `b${count}`, at, start);
    return join(from, at);
  };

  // Wherever they are
  const repo = project("Repo [1]"), other = project("other"), lib = [`lib/other/${own}`, `lib/other/${out}`];
  const trees = [".claude/worktrees/a", ".gemini/antigravity/worktrees/b", ".worktrees/c", ".wt/d e", "worktrees/f", "in [x]/g", "a/b/c/d/deep", "../outside"];
  for (const at of trees) tree(repo, at);
  sees(repo, own);
  const mine = ["docs/worktrees/mine.png", "in x/g/mine.png", "sub/part.png", "worktrees/sub/part.png"]; // these only look like one
  for (const name of mine) write(join(repo, name), "abc");
  for (const name of ["sub", "worktrees/sub"]) { // submodules
    write(join(repo, name, ".git"), `gitdir: ${join(repo, ".git/modules", name)}\n`);
    write(join(repo, ".git/modules", name, "index"), "");
  }
  git(other, "-c", "worktree.useRelativePaths=true", "worktree", "add", "-q", "-b", "o", join(repo, "lib/other"), "next"); // of a project that isn't here
  sees(repo, own, ...mine, ...lib);
  if (typed(join(dir, "repo [1]"))) sees(join(dir, "repo [1]"), own, ...mine, ...lib);

  // What was made there
  const news: string[] = [], add = (name: string, text: string, second?: number) => { made(join(repo, name), text, second); news.push(name); };
  trees.slice(0, -1).forEach((at, i) => add(`${at}/${i ? "new" : "docs/worktrees"}/${i}.png`, "abcd")); // one in a folder that is only called so
  add(`${trees[1]}/${own}`, "changed");
  add(`${trees[2]}/${own}`, "xyz"); // as long, but not the same
  made(join(repo, trees[3]!, own), "abc"); // only written again
  write(join(repo, trees[0]!, "sub/.git"), `gitdir: ${git(join(repo, trees[0]!), "rev-parse", "--absolute-git-dir")}/modules/sub\n`);
  made(join(repo, trees[0]!, "sub/part.png"), "abc");
  made(join(repo, trees[5]!, "new/1.png"), "abcd", 80); // a newer worktree has the same
  add(`${trees[5]}/new/2.png`, "dcba", 80); // and here it has another one
  sees(repo, own, ...mine, ...lib, ...news);
  const one = join(repo, trees[4]!), inner = tree(one, "made/here"); // one in another
  made(join(inner, "old.png"), "abcdef", -3600); // it was put there with its time, as unzip does
  for (const name of news.splice(2, 3)) rmSync(join(repo, name));
  sees(repo, own, ...mine, ...lib, ...news, "worktrees/f/made/here/old.png");

  around = { GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other, GIT_INDEX_FILE: join(other, ".git/index") }; // it asks about another one
  sees(repo, own, ...mine, ...lib, ...news, "worktrees/f/made/here/old.png");
  around = undefined;

  // Where Git isn't installed, or fails, it goes by the time. So it does if Git's folder for a worktree has another path, as in a container.
  const far = ".any/worktrees/w", from = join(repo, far);
  made(join(from, ".git"), "gitdir: /nowhere/.git/worktrees/w\n", 0);
  made(join(from, own), "abc");
  made(join(from, "10.png"), "abcde", 10);
  made(join(from, "11.png"), "abcde", 11);
  sees(repo, own, ...mine, ...lib, ...news, "worktrees/f/made/here/old.png", `${far}/11.png`);
  const failing = write(join(dir, "failing/git"), "#!/bin/sh\nexit 1\n", 0o755), without = dirname(write(join(dir, "without/git"), ""));
  if (!WINDOWS) execFileSync("/bin/sh", ["-c", 'ln -s /usr/bin/* /bin/* "$1" 2>/dev/null; rm "$1/git"', "sh", without]); // all the others
  for (const PATH of WINDOWS ? [process.env.PATH!.split(";").filter(at => !existsSync(join(at, "git.exe"))).join(";")] : [without, `${dirname(failing)}:${env().PATH}`]) {
    around = { PATH };
    sees(repo, own, ...mine, ...lib, ...news, `${far}/11.png`);
  }
  around = undefined;

  // Other copies in such places are only compared with the project: a clone, and what is left of a worktree. It needs no Git.
  const plain = join(dir, "plain");
  for (const at of ["", ".any/worktrees/w", ".worktrees/left", "in/app", "in/app/.any/worktrees/w"]) write(join(plain, at, own), at.startsWith("in") ? "xyz" : "abc");
  git(plain, "clone", "-q", other, ".worktrees/clone");
  for (const at of [".any/worktrees/w", ".worktrees/clone", "in/app/.any/worktrees/w"]) write(join(plain, at, "docs/mine.png"), at);
  write(join(plain, "worktrees/w", own), "abc"); // nothing tells that this is one
  sees(plain, own, "in/app/art/one.png", `worktrees/w/${own}`, ".any/worktrees/w/docs/mine.png", ".worktrees/clone/docs/mine.png", "in/app/.any/worktrees/w/docs/mine.png");

  // Not too many, and they take no place of the project's own.
  for (let i = 0; i < 12; i++) made(join(repo, trees[0]!, `many/${i}.png`), "abcd", 100 + i);
  sees(repo, own, ...mine, ...lib, ...Array.from({ length: 10 }, (_, i) => `${trees[0]}/many/${i + 2}.png`));
  const fill = (last: number) => { for (let i = 0; i < 31; i++) made(join(repo, `own/${i}.png`), "abc", i < 29 ? 200 : last); };
  fill(50);
  const all = listed(repo);
  assert.equal(all.length, 40);
  assert.equal(all.filter(file => file.includes("/own/")).length, 30);
  fill(200);
  assert.ok(listed(repo).every(file => file.includes("/own/"))); // they come up as long as they are newer

  // From inside of one
  sees(one, own, out, "made/here/old.png");
  rmSync(join(inner, ".git")); // no longer a worktree
  sees(one, own, out, `made/here/${own}`, `made/here/${out}`, "made/here/old.png");
  write(join(dir, ".hidden/venv/worktrees/mine.png"), "abc"); // the project's own place and name don't count
  sees(join(dir, ".hidden/venv"), "worktrees/mine.png");

  // What Git brings in later wasn't made there either, and what was committed or added there was, whatever Git does with it.
  const two = "art/two.png", three = "art/three.png", more = "more(of)/it", brought = { [two]: "abcd", [three]: "abcd", "code.js": "a" };
  const check = (app: string, expected: string[], act: (at: string) => void) => {
    const name = `.wt/${count}`, at = tree(app, name);
    write(join(at, "mine.png"), "abcd"); // at once
    act(at);
    sees(app, own, ...expected.map(file => `${name}/${file}`));
    rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // Windows may still look at what is new
  };
  const app = project("app");
  branch(app, more, brought);
  for (const args of [["merge"], ["pull", "--no-rebase", "."], ["merge", "--no-ff"], ["reset", "--hard"], ["checkout", "--detach"], ["cherry-pick"]]) check(app, ["mine.png"], at => git(at, ...args, more));
  for (const args of [["merge", more], ["rebase", more], ["pull", "--rebase", ".", `${more}:copy`]]) check(app, ["mine.png"], at => { commit(at); git(at, ...args); });
  check(app, ["mine.png"], at => { commit(at); git(at, "checkout", more); git(at, "checkout", "-"); }); // away from it, and back
  branch(app, "kept", { ".any/worktrees/w/kept.png": "abcd" }); // a place for worktrees, but it is in Git
  check(app, ["mine.png"], at => git(at, "merge", "kept"));
  check(app, ["mine.png", "new.png"], at => { commit(at); write(join(at, "new.png"), "abcd"); commit(at, "--amend"); });
  check(app, ["mine.png", two], at => { git(at, "merge", more); write(join(at, two), "changed"); });
  check(app, ["mine.png", three], at => { git(at, "merge", more); git(at, "rm", "-q", two); git(at, "commit", "-q", "-m", "a"); write(join(at, three), "added"); git(at, "add", three); });
  for (const how of ["merge", "cherry-pick"]) for (const solved of [false, true]) { // it stops, as both have something else
    check(app, solved && how !== "merge" ? ["mine.png"] : ["mine.png", "new.png"], at => { // all of a pick looks the same in the end
      write(join(at, "code.js"), "b");
      commit(at);
      assert.throws(() => git(at, how, more));
      write(join(at, "new.png"), "abcd");
      if (solved) { write(join(at, "code.js"), "ab"); commit(at); } else git(at, "add", "new.png");
    });
  }
  for (const done of [false, true]) check(app, ["mine.png", out], at => { // all of it is committed there
    git(at, "checkout", "-q", "--orphan", `empty${done}`);
    if (done) commit(at); else git(at, "add", ".");
    git(at, "config", "grep.patternType", "fixed");
    git(at, "config", "log.showRoot", "false");
  });
  check(app, ["late.png"], at => { // nothing tells that, so it goes by the time
    git(at, "config", "core.logAllRefUpdates", "false");
    rmSync(join(git(at, "rev-parse", "--absolute-git-dir"), "logs/HEAD"));
    made(join(at, "late.png"), "abcd");
    commit(at);
    git(at, "config", "--unset", "core.logAllRefUpdates");
  });
  for (const since of [80, 120, -700]) { // Git is writing there, or only begins, or was stopped in the middle
    check(app, ["mine.png", ...since === 80 ? [] : [two]], at => {
      made(join(at, two), "abcd");
      writeAt(join(git(at, "rev-parse", "--absolute-git-dir"), "index.lock"), "", now + since);
    });
    assert.equal(busy, since === 80);
  }
  let store = true; // where Git keeps what it notes: older ones don't know another way
  try { git(dir, "init", "-q", "--ref-format=reftable", "try"); } catch { store = false; }
  if (store) {
    const table = project("table", "--ref-format=reftable");
    branch(table, more, brought);
    check(table, ["mine.png"], at => { commit(at); git(at, "merge", more); });
  }

  // Git may run programs that the settings of a project name, and fetch what is missing. Not for the list.
  const ran = join(dir, "ran"), program = write(join(dir, "program"), `#!/bin/sh\ncase "$*" in *-bsau*) echo; echo '[GNUPG:] SIG_CREATED ' >&2 ;; *) echo >'${ran.replaceAll("\\", "/")}' ;; esac\n`, 0o755);
  check(app, ["mine.png", two], at => {
    write(join(at, ".gitattributes"), "*.png filter=any\n");
    git(at, "add", ".gitattributes");
    git(at, "commit", "-q", "-m", "a");
    git(at, "merge", more);
    git(at, "add", ".");
    git(at, ...WINDOWS ? ["commit"] : ["-c", `gpg.program=${program}`, "commit", "-S"], "-q", "-m", "a");
    const lost = git(at, "rev-parse", "next^{tree}"), runs = program.replaceAll("\\", "/"); // the first commit needs it
    for (const [name, value] of Object.entries({
      "core.fsmonitor": `'${runs}'`, "filter.any.clean": `'${runs}'`, "gpg.program": runs, "log.showSignature": "true",
      "remote.any.url": `ext::${runs.replaceAll(" ", "% ")}`, "remote.any.promisor": "true", "protocol.ext.allow": "always",
    })) git(at, "config", name, value);
    rmSync(join(app, ".git/objects", lost.slice(0, 2), lost.slice(2)), { force: true });
    made(join(at, two), "dcba"); // as long as before
    rmSync(ran, { force: true });
  });
  assert.ok(!existsSync(ran));

  // It looks as deep into a worktree as into the project, and not at all that a build has written again.
  const again = project("again [x]"), there = tree(again, ".claude/worktrees/w"), deep = "1/2/3/4/5/6";
  for (const name of [`${deep}/7/in.png`, `${deep}/7/8/out.png`]) write(join(again, name), "abc");
  made(join(there, deep, "in.png"), "abcdef");
  made(join(there, deep, "7/out.png"), "abcdef");
  const same = Array.from({ length: 8 }, (_, i) => `same/${i}.png`);
  for (const name of same) write(join(again, name), "abc");
  same.forEach((name, i) => made(join(there, name), ["abc", "abc", "xyz", "abc", "abc", "abc", "xyz", "abcd"][i]!, 90 - i));
  for (const [at, text] of [[again, "a"], [there, "b"]] as const) { made(join(at, "big.png"), text); truncateSync(join(at, "big.png"), 100_000_001); utimesSync(join(at, "big.png"), now + 90, now + 90); }
  sees(again, own, `${deep}/7/in.png`, ...same, "big.png", `.claude/worktrees/w/${deep}/in.png`, ".claude/worktrees/w/same/2.png", ".claude/worktrees/w/same/7.png");

  const several = project("several/app"); // a folder of projects
  for (const at of [".claude/worktrees/x", "trees/y", "../app-z"]) { made(join(tree(several, at), "new.png"), "x".repeat(count)); made(join(several, at, own), "abc"); }
  write(join(project("several/b"), own), "xyz"); // another one, with other files
  const bare = (at: string) => { git(dir, "clone", "-q", "--bare", other, join(at, ".bare")); write(join(at, ".git"), "gitdir: ./.bare\n"); tree(at, "main", "HEAD"); tree(at, ".claude/worktrees/h", "HEAD"); return at; };
  made(join(bare(join(dir, "several/hub")), ".claude/worktrees/h/new.png"), "x");
  for (const at of ["several", "Several"]) if (typed(join(dir, at))) sees(join(dir, at), "app/art/one.png", "b/art/one.png", "app/.claude/worktrees/x/new.png", "app/trees/y/new.png", "app-z/new.png", "hub/main/art/one.png", "hub/.claude/worktrees/h/new.png");

  const hub = bare(join(dir, "hub")); // a folder that is there to hold them
  const all12 = Array.from({ length: 12 }, (_, i) => `.claude/worktrees/h/${i}.png`);
  for (const name of all12) write(join(hub, name), "abc");
  sees(hub, "main/art/one.png", ".claude/worktrees/h/art/one.png", ...all12);
  tree(join(hub, "main"), "wt/n");
  sees(join(hub, "main"), own);
  const turned = project("turned"); // and one that became that
  tree(turned, ".wt/m");
  git(turned, "config", "core.bare", "true");
  rmSync(join(turned, "art"), { recursive: true });
  sees(turned, `.wt/m/${own}`, `.wt/m/${out}`);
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
