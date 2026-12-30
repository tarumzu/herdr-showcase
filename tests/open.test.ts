// bin/open shows what an agent opens, and leaves the rest to the real open.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { type Env, copy, detached, folder, read, sh, until, write } from "./helpers.ts";

const HERDR = { HC_TERMINAL_ID: "t1" };
const dir = folder(), log = join(dir, "log"), script = copy("bin/open", join(dir, "mod/bin/open"));
const real = write(join(dir, "real"), `#!/bin/sh\necho "real: $*" >> "$LOG"\n`, 0o755);
const parts = read(script).split("real=/usr/bin/open\n");
assert.equal(parts.length, 2);
write(script, parts.join(`real='${real}'\n`), 0o755);
write(join(dir, "mod/show.sh"), `[ -z "$FAIL" ] || exit 1\necho "showcase: $*" >> "$LOG"\n`);
for (const name of ["a.png", "b.MP3", "c.mp4", "d.pdf", "e.md", "f.apk", "page.html", "code.js", "g.zip"]) write(join(dir, name), "x");
let n = 0;

// Gives a command a terminal, as Herdr does. Two of them are an agent's terminal in Herdr's.
const tty = write(join(dir, "tty"), process.platform === "darwin"
  ? '#!/bin/sh\nexec script -q /dev/null "$@" </dev/null\n'
  : `#!/bin/sh\nexec script -qec "$(printf "'%s' " "$@")" /dev/null </dev/null\n`, 0o755);

/** What an agent gets: it runs in a terminal, but reads the output of its commands itself. */
function agent(args: string[], more?: Env) {
  const mine = `${log}${n++}`;
  const r = sh(tty, ["/bin/sh", "-c", '"$@" >"$LOG.out" 2>"$LOG.err"; echo $? >"$LOG.code"', "sh", script, ...args], { cwd: dir, env: { ...HERDR, LOG: mine, ...more } });
  assert.equal(r.code, 0, r.err);
  assert.equal(read(`${mine}.code`), "0\n");
  return { did: read(mine).trim(), err: read(`${mine}.err`) };
}

for (const name of ["a.png", "b.MP3", "c.mp4", "d.pdf", "e.md", "f.apk"]) test(`an agent's ${name} is shown`, () => {
  assert.equal(agent([name]).did, `showcase: ${name}`);
});
test("several files are shown together", () => assert.equal(agent(["a.png", "d.pdf"]).did, "showcase: a.png d.pdf"));

for (const args of [["page.html"], ["code.js"], ["g.zip"], ["https://example.com/a.png"], ["."], ["missing.png"], ["-a", "Preview", "a.png"], ["-R", "a.png"], ["a.png", "code.js"], []])
  test(`the real one gets: open ${args.join(" ")}`, () => assert.equal(agent(args).did, `real: ${args.join(" ")}`.trim()));

test("outside Herdr the real one gets everything", () => assert.equal(agent(["a.png"], { HC_TERMINAL_ID: "" }).did, "real: a.png"));

test("the real one takes over if Showcase can't show it", () => {
  const r = agent(["a.png"], { FAIL: "1" });
  assert.equal(r.did, "real: a.png");
  assert.match(r.err, /couldn't show it/);
});

async function typed(line: string, more?: Env) {
  const mine = `${log}${n++}`;
  detached(`cd "$DIR" && ${line}`, { ...HERDR, LOG: mine, DIR: dir, OPEN: script, TTY: tty, ...more });
  return (await until(() => read(mine))).trim();
}
test("what a person types goes to the real one", async () =>
  assert.equal(await typed(`"$TTY" "$OPEN" a.png`), "real: a.png"));
test("an agent's own terminal inside Herdr's is told apart", async () =>
  assert.equal(await typed(`"$TTY" "$TTY" "$OPEN" a.png`), "showcase: a.png"));
test("an app that was started from the terminal gets the real one", async () =>
  assert.equal(await typed('"$OPEN" a.png'), "real: a.png"));
test("Claude Code is known by its variable", async () =>
  assert.equal(await typed(`"$TTY" "$OPEN" a.png`, { CLAUDECODE: "1" }), "showcase: a.png"));

const stand = copy("bin/linux/xdg-open", join(dir, "mod/bin/linux/xdg-open"));
write(join(dir, "usr bin/xdg-open"), read(real), 0o755);
test("on Linux it stands in for xdg-open, and finds the real one behind it", async () => {
  const PATH = `${join(dir, "mod/bin/linux")}:${join(dir, "usr bin")}:/usr/bin:/bin`;
  assert.equal(await typed(`"$TTY" sh -c '"$STAND" a.png | cat'`, { STAND: stand, PATH }), "showcase: a.png");
  assert.equal(await typed(`"$TTY" sh -c '"$STAND" page.html | cat'`, { STAND: stand, PATH }), "real: page.html");
});
test("on Linux an app that was started from the terminal gets the real one", async () =>
  assert.equal(await typed(`"$STAND" a.png`, { STAND: stand, PATH: `${join(dir, "mod/bin/linux")}:${join(dir, "usr bin")}:/usr/bin:/bin` }), "real: a.png"));
test("two copies in PATH don't call each other for ever", () => {
  const mine = `${log}${n++}`, second = join(dir, "clone/bin");
  copy("bin/open", join(second, "open"));
  copy("bin/linux/xdg-open", join(second, "linux/xdg-open"));
  const PATH = [join(dir, "mod/bin/linux"), join(second, "linux"), join(dir, "mod/bin/linux"), join(dir, "usr bin"), "/usr/bin", "/bin"].join(":");
  for (const first of [stand, join(second, "linux/xdg-open")]) assert.equal(sh(first, ["page.html"], { cwd: dir, env: { ...HERDR, LOG: mine, PATH } }).code, 0);
  assert.equal(read(mine), "real: page.html\n".repeat(2));
  // Without a real one behind them it says so. The system may have one, so only a few programs are in PATH.
  execFileSync("sh", ["-c", 'mkdir "$1" && for t in sh dirname ps tr; do ln -s "$(command -v $t)" "$1/$t"; done', "sh", join(dir, "few")]);
  const none = sh(stand, ["page.html"], { cwd: dir, env: { ...HERDR, LOG: mine, PATH: [...PATH.split(":").slice(0, 3), join(dir, "few")].join(":") } });
  assert.deepEqual([none.code, none.err], [127, "xdg-open: not found\n"]);
});
