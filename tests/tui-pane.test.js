// The TUI's pane from start to end, with a pipe in place of the terminal and a stand-in for herdr.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, renameSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters as plain } from "node:util";
import { MOD, REPO, WINDOWS, env, folder, pdf, png, read, until, wav, write } from "./helpers.js";

const SCRIPT = join(REPO, "herdr-tui/showcase.js");

// Windows makes its program when it is first needed. Once is enough here.
const made = WINDOWS ? join(folder(), "bin") : null;
if (made) execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(MOD, "platform/windows/build.ps1"), made]);

function start(project, state, more) {
  if (made) cpSync(made, join(state, "bin"), { recursive: true });
  const child = spawn(process.execPath, [SCRIPT, "view", project], { env: env({ HERDR_PLUGIN_STATE_DIR: state, SDL_AUDIODRIVER: "dummy", ...more }) });
  let out = "", from = 0;
  child.stdout.setEncoding("utf8").on("data", d => { out += d; });
  child.stderr.setEncoding("utf8").on("data", d => { out += d; });
  const done = new Promise(end => { child.on("exit", end); });
  return {
    type(keys) { from = out.length; child.stdin.write(keys); },
    shows: (what, ms) => until(() => what.test(plain(out.slice(from))), ms).then(ok => assert.ok(ok, `${what} in ${JSON.stringify(plain(out.slice(from)).slice(-1500))}`)),
    sends: what => until(() => what.test(out.slice(from))).then(ok => assert.ok(ok, String(what))),
    done, child,
  };
}

test("a pane shows the newest file, follows new ones, and turns pages", async t => {
  const dir = folder(), project = join(dir, "project"), one = write(join(project, "one.png"), png(40, 20));
  utimesSync(one, 1e9, 1e9);
  const v = start(project, join(dir, "state"));
  t.after(() => v.child.kill());
  v.type("\x1b[6;40;20t\x1b_Gi=1;OK\x1b\\\x1b[?62c");
  await v.shows(/one\.png[\s\S]*40×20/);
  await v.sends(/\x1b_Ga=T,f=100/); // eslint-disable-line no-control-regex
  await v.sends(/\x1b_Ga=p,i=\d+,p=1,C=1/); // eslint-disable-line no-control-regex
  v.type("");
  write(join(project, "sub/two.pdf"), pdf(3));
  await v.shows(/two\.pdf[\s\S]*1 \/ 3/);
  v.type("\x1b[C");
  await v.shows(/2 \/ 3/);
  v.type("j");
  await v.shows(/40×20/);
  v.type("q");
  assert.equal(await v.done, 0);
});

test("a folder that is moved in or out is noticed", async t => {
  const dir = folder(), project = join(dir, "project");
  write(join(project, "one.md"), "first"); utimesSync(join(project, "one.md"), 1e9, 1e9);
  write(join(dir, "made/two.md"), "second");
  const v = start(project, join(dir, "state"));
  t.after(() => v.child.kill());
  await v.shows(/first/);
  await sleep(1000); // the watcher takes a moment to start
  v.type("");
  renameSync(join(dir, "made"), join(project, "made"));
  await v.shows(/second/);
  v.type("");
  renameSync(join(project, "made"), join(dir, "made"));
  await v.shows(/first/);
});

test("without Kitty graphics a picture is made of blocks", async t => {
  const dir = folder(), project = join(dir, "project"), v = (write(join(project, "one.png"), png(40, 20)), start(project, join(dir, "state")));
  t.after(() => v.child.kill());
  v.type("\x1b[?62c");
  await v.shows(/▀{40}/);
  v.child.stdin.end(); // the pane is closed
  assert.equal(await v.done, 0);
});

test("a sound's length is shown, and closing leaves nothing playing", async t => {
  const dir = folder(), project = join(dir, "project"), v = (write(join(project, "quiet.wav"), wav(8)), start(project, join(dir, "state")));
  t.after(() => v.child.kill());
  await v.shows(/▶ {2}0:00 \/ 0:08/);
  v.type(" "); // its first half is silent
  await v.shows(/⏸ {2}0:0/);
  const players = () => WINDOWS ? existsSync(join(dir, "state/bin/players")) && readdirSync(join(dir, "state/bin/players")).length : spawnSync("pgrep", ["-f", `platform/.*/player.* ${project}/quiet.wav`], { encoding: "utf8" }).stdout.trim();
  assert.ok(await until(players));
  if (WINDOWS) v.child.stdin.end(); else v.child.kill("SIGHUP");
  await v.done;
  assert.ok(await until(() => !players()));
});

test("open starts one pane per tab, and then goes back to it", { skip: WINDOWS }, () => {
  const dir = folder(), log = join(dir, "log"), state = join(dir, "state"), list = join(dir, "panes.json");
  const herdr = write(join(dir, "herdr"), `#!/bin/sh\nif [ "$1 $2" = "pane list" ]; then cat "${list}"; else echo "$@" >> "${log}"; fi\n`, 0o755);
  const more = { HERDR_BIN_PATH: herdr, HERDR_PLUGIN_ID: "tarumzu.showcase", HERDR_PLUGIN_STATE_DIR: state, HERDR_TAB_ID: "w1:t1", HERDR_PANE_ID: "w1:p1" };
  const open = () => { const r = spawnSync(process.execPath, [SCRIPT, "open"], { env: env(more), encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  const panes = (...ids) => write(list, JSON.stringify({ result: { panes: ids.map(id => ({ pane_id: id, tab_id: "w1:t1" })) } }));
  panes("w1:p1");
  open();
  write(join(state, "panes/w1_t1"), "w1:p2"); // as the pane does when it starts
  panes("w1:p1", "w1:p2");
  open();
  panes("w1:p1"); // it was closed
  open();
  const fresh = "plugin pane open --plugin tarumzu.showcase --entrypoint view --target-pane w1:p1 --direction right --no-focus";
  assert.deepEqual(read(log).trim().split("\n"), [fresh, "plugin pane focus w1:p2", fresh]);
});
