// bin/open shows what an agent opens, and leaves the rest to the real open.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { copy, detached, folder, read, sh, until, write } from "./helpers.js";

const HERDR = { HC_TERMINAL_ID: "t1" };
const dir = folder(), log = join(dir, "log"), script = copy("bin/open", join(dir, "mod/bin/open"));
const real = write(join(dir, "real"), `#!/bin/sh\necho "real: $*" >> "$LOG"\n`, 0o755);
const parts = read(script).split("real=/usr/bin/open\n");
assert.equal(parts.length, 2);
write(script, parts.join(`real='${real}'\n`), 0o755);
write(join(dir, "mod/show.sh"), `[ -z "$FAIL" ] || exit 1\necho "showcase: $*" >> "$LOG"\n`);
for (const name of ["a.png", "b.MP3", "c.mp4", "d.pdf", "e.md", "f.apk", "page.html", "code.js", "g.zip"]) write(join(dir, name), "x");
let n = 0;

/** What an agent gets: its output is read, not on a terminal. */
function agent(args, more) {
  const mine = `${log}${n++}`;
  const r = sh(script, args, { cwd: dir, env: { ...HERDR, LOG: mine, ...more } });
  assert.equal(r.code, 0);
  return { did: read(mine).trim(), err: r.err };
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

// Gives a command a terminal, as Herdr does. Two of them are an agent's terminal in Herdr's.
const tty = write(join(dir, "tty"), process.platform === "darwin"
  ? '#!/bin/sh\nexec script -q /dev/null "$@"\n'
  : `#!/bin/sh\nexec script -qec "$(printf "'%s' " "$@")" /dev/null\n`, 0o755);
async function typed(line, more) {
  const mine = `${log}${n++}`;
  detached(`cd "$DIR" && ${line}`, { ...HERDR, LOG: mine, DIR: dir, OPEN: script, TTY: tty, ...more });
  return (await until(() => read(mine))).trim();
}
test("what a person types goes to the real one", async () =>
  assert.equal(await typed(`"$TTY" "$OPEN" a.png`), "real: a.png"));
test("an agent's own terminal inside Herdr's is told apart", async () =>
  assert.equal(await typed(`"$TTY" "$TTY" "$OPEN" a.png`), "showcase: a.png"));
test("Claude Code is known by its variable", async () =>
  assert.equal(await typed(`"$TTY" "$OPEN" a.png`, { CLAUDECODE: "1" }), "showcase: a.png"));

test("on Linux it stands in for xdg-open, and finds the real one behind it", () => {
  const mine = `${log}${n++}`, stand = copy("bin/linux/xdg-open", join(dir, "mod/bin/linux/xdg-open"));
  write(join(dir, "usr bin/xdg-open"), read(real), 0o755);
  const go = (args, path) => sh(stand, args, { cwd: dir, env: { ...HERDR, LOG: mine, PATH: `${join(dir, "mod/bin/linux")}:${path}/usr/bin:/bin` } });
  assert.equal(go(["a.png"], `${join(dir, "usr bin")}:`).code, 0);
  assert.equal(go(["page.html"], `${join(dir, "usr bin")}:`).code, 0);
  assert.deepEqual(read(mine).trim().split("\n"), ["showcase: a.png", "real: page.html"]);
});
