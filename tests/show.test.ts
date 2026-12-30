// show.sh against a stand-in for herdr-app that notes what it is asked.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { copy, env, folder, read, sh, write } from "./helpers.ts";

const HERDR = `#!/bin/sh
echo "$*" >> "$STATE/log"
[ ! -e "$STATE/down" ] || exit 1
case "$1 $2" in
"ls ") echo '{"spaces":[{"tabs":[{"id":"tab/1","terminals":[{"terminal":"t1","pane":"p1"}]},{"id":"tab/2","terminals":[{"terminal":"t2","pane":"p2"}]}]}]}' ;;
"status ") echo '{"tab":"tab/1","focused_pane":"p1"}' ;;
"do pane.split") sleep 0.2; touch "$STATE/open"; echo '{ "ok": true, "pane": "p9" }' ;;
"do pane.resize") [ -e "$STATE/open" ] || echo "no pane p9" ;;
"do showcase.wake") exit 1 ;;
esac
`;
function setup() {
  const dir = folder(), state = join(dir, "state"), home = join(dir, "herdr app");
  const script = copy("show.sh", join(home, "mods/showcase/show.sh"));
  copy("platform", join(home, "mods/showcase/platform"));
  write(join(dir, "bin/herdr-app"), HERDR, 0o755); write(join(state, "log"), "");
  const options = (terminal?: string) => ({ cwd: dir, env: { PATH: `${join(dir, "bin")}:${env().PATH}`, STATE: state, HC_TERMINAL_ID: terminal ?? "t1" } });
  for (const name of ["a b.png", "c.mp3"]) write(join(dir, name), "x");
  return { dir, state, script, options, show: (files: string[], terminal?: string) => sh(script, files, options(terminal)),
    given: (tab: string) => read(join(home, "data/showcase/open", tab)), asked: (what: string) => read(join(state, "log")).split("\n").filter(l => l.startsWith(what)) };
}

test("opens a pane beside the terminal, once", () => {
  const s = setup(), path = join(s.dir, "a b.png");
  assert.deepEqual(s.show(["a b.png"]), { code: 0, out: `shown in Showcase:\n${path}\n`, err: "" });
  assert.equal(s.given("tab_1"), path + "\n");
  assert.equal(s.given("tab_1.pane"), "p9");
  assert.equal(s.asked("do pane.split").length, 1);
  assert.match(s.asked("do pane.split")[0], /"pane":"p1"/);
  assert.deepEqual(s.asked("do pane.focus"), ['do pane.focus {"pane":"p1"}']); // the keyboard stays where it was

  assert.equal(s.show(["c.mp3", "a b.png"]).code, 0);
  assert.equal(s.given("tab_1"), `${join(s.dir, "c.mp3")}\n${path}\n`);
  assert.equal(s.asked("do pane.split").length, 1);
});

test("a file is given by its real path, as in the list", () => {
  const s = setup();
  symlinkSync(".", join(s.dir, "way"));
  assert.equal(s.show(["way/c.mp3"]).code, 0);
  assert.equal(s.given("tab_1"), join(s.dir, "c.mp3") + "\n");
});

test("opens another if its pane was closed", () => {
  const s = setup();
  s.show(["a b.png"]);
  rmSync(join(s.state, "open"));
  s.show(["a b.png"]);
  assert.equal(s.asked("do pane.split").length, 2);
});

test("a terminal in a hidden tab leaves the shown one alone", () => {
  const s = setup();
  assert.equal(s.show(["a b.png"], "t2").code, 0);
  assert.equal(s.given("tab_2"), join(s.dir, "a b.png") + "\n");
  assert.match(s.asked("do pane.split")[0], /"pane":"p2"/);
  assert.deepEqual(s.asked("do pane.focus"), []);
});

test("calls at the same moment open one pane", async () => {
  const s = setup();
  const codes = await Promise.all([1, 2, 3].map(() => new Promise(done =>
    spawn("/bin/sh", [s.script, "a b.png"], { ...s.options(), env: env(s.options().env), stdio: "ignore" }).on("exit", done))));
  assert.deepEqual(codes, [0, 0, 0]);
  assert.equal(s.asked("do pane.split").length, 1);
});

test("says what is wrong", () => {
  const s = setup();
  assert.equal(s.show([]).code, 2);
  const missing = s.show(["a b.png", "nope.png"]);
  assert.equal(missing.code, 1);
  assert.match(missing.err, /no such file: nope\.png/);
  write(join(s.state, "down"), "");
  const down = s.show(["a b.png"]);
  assert.equal(down.code, 1);
  assert.match(down.err, /can't reach Herdr/);
  assert.equal(dirname(s.given("tab_1")), "."); // nothing was given
});
