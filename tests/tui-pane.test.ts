// The TUI's pane from start to end, with a pipe in place of the terminal and a stand-in for herdr.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, renameSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters as plain } from "node:util";
import { REPO, WINDOWS, env, folder, madeForWindows, pdf, png, read, until, wav, write } from "./helpers.ts";

const SCRIPT = join(REPO, "herdr-tui/showcase.ts"), made = WINDOWS ? madeForWindows() : null;

function start(project: string, state: string, more?: Record<string, string>) {
  if (made) cpSync(made, join(state, "bin"), { recursive: true });
  const child = spawn(process.execPath, [SCRIPT, "view", project], { env: env({ HERDR_PLUGIN_STATE_DIR: state, SDL_AUDIODRIVER: "dummy", ...more }) });
  let out = "", from = 0;
  child.stdout.setEncoding("utf8").on("data", (d: string) => { out += d; });
  child.stderr.setEncoding("utf8").on("data", (d: string) => { out += d; });
  const done = new Promise<number | null>(end => { child.on("exit", end); });
  return {
    type(keys: string) { from = out.length; child.stdin.write(keys); },
    shows: (what: RegExp, ms?: number) => until(() => what.test(plain(out.slice(from))), ms).then(ok => assert.ok(ok, `${what} in ${JSON.stringify(plain(out.slice(from)).slice(-1500))}`)),
    sends: (what: RegExp) => until(() => what.test(out.slice(from))).then(ok => assert.ok(ok, String(what))),
    said: () => out.slice(from),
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

test("what is made in a worktree while Git writes there comes up once that is done", async t => {
  const dir = folder(), project = join(dir, "project"), tree = join(project, ".claude/worktrees/w"), own = join(project, ".git/worktrees/w");
  write(join(project, ".git/index"), "DIRC");
  write(join(own, "commondir"), "../..\n");
  const lock = write(join(own, "index.lock"), "");
  for (const file of [write(join(tree, ".git"), "gitdir: ../../../.git/worktrees/w\n"), write(join(project, "one.md"), "first")]) utimesSync(file, 1e9, 1e9);
  const v = start(project, join(dir, "state"));
  t.after(() => v.child.kill());
  await v.shows(/first/);
  await sleep(1000); // the watcher takes a moment to start
  write(join(tree, "two.md"), "second");
  write(join(project, "three.md"), "third");
  await v.shows(/third/);
  assert.doesNotMatch(v.said(), /two\.md/);
  rmSync(lock); // nobody tells of that
  await v.shows(/two\.md/);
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
  await v.shows(/▶ {2}0:00 {2}●─+ {2}0:08/);
  v.type(" "); // its first half is silent
  await v.shows(/⏸ {2}0:0/);
  const players = () => WINDOWS ? existsSync(join(dir, "state/bin/players")) && readdirSync(join(dir, "state/bin/players")).length : spawnSync("pgrep", ["-f", `platform/.*/player.* ${project}/quiet.wav`], { encoding: "utf8" }).stdout.trim();
  assert.ok(await until(players));
  if (WINDOWS) v.child.stdin.end(); else v.child.kill("SIGHUP");
  await v.done;
  assert.ok(await until(() => !players()));
});

test("the bars are dragged, and the volume is kept", async t => {
  const dir = folder(), project = join(dir, "project"), state = join(dir, "state"), volume = join(state, "volume");
  write(join(project, "quiet.wav"), wav(8));
  const v = start(project, state);
  t.after(() => v.child.kill());
  await v.shows(/●─+ {2}0:08[\s\S]*Volume +━+● {2}100%/);
  // In 80 x 24 cells both bars go from column 14 to 69, in the rows 14 and 15.
  const mouse = (code: number, x: number, y: number, end = "M") => v.type(`\x1b[<${code};${x};${y}${end}`), level = () => read(volume);
  mouse(0, 47, 15);
  await v.shows(/ {2}60%/);
  assert.equal(level(), "0.3600 60\n");
  mouse(32, 2, 17); // the pointer may leave the bar
  await v.shows(/●─+ {2}muted/);
  assert.equal(level(), "0 100\n");
  mouse(32, 80, 1);
  await v.shows(/━● {2}100%/);
  mouse(0, 80, 1, "m");
  mouse(32, 42, 15); // nothing is held any more
  mouse(0, 42, 14);
  await v.shows(/▶ {2}0:04/);
  mouse(32, 56, 14);
  await v.shows(/▶ {2}0:06/);
  mouse(0, 56, 14, "m");
  assert.equal(level(), "1.0000 100\n");
  v.type("-");
  await v.shows(/━●─+ {2}90%/);
  assert.equal(level(), "0.8100 90\n");
  v.type("m");
  await v.shows(/●─+ {2}muted/);
  assert.equal(level(), "0 90\n");
  v.type("m");
  await v.shows(/90%/);
  v.type("\x1b[D"); // from where the bar was let go
  await v.shows(/▶ {2}0:01/);
  v.type("q");
  await v.done;
  write(volume, "0.0400 20\n"); // by another pane
  const again = start(project, state);
  t.after(() => again.child.kill());
  await again.shows(/ {2}20%/);
  write(volume, "0.0900 30\n");
  again.type("+");
  await again.shows(/ {2}40%/);
  again.type(" ");
  await again.shows(/⏸ {2}0:0/);
  again.type("\x1b[<0;69;14M\x1b[<0;69;14m"); // to the end: it stops there
  await again.shows(/▶ {2}0:08 {2}━+● {2}0:08/);
  await sleep(700);
  assert.doesNotMatch(plain(again.said()), /0:00/);
  again.type("\x1b[<0;42;14M");
  await again.shows(/▶ {2}0:04/);
  write(join(project, "newer.md"), "# Newer"); // it doesn't take the bar away from the pointer
  await again.shows(/newer\.md/);
  await sleep(700);
  assert.doesNotMatch(plain(again.said()), /# Newer/);
  again.type("\x1b[<16;42;14m"); // let go with Ctrl held
  await again.shows(/# Newer/);
});

test("open starts one pane per tab, and then goes back to it", { skip: WINDOWS }, () => {
  const dir = folder(), log = join(dir, "log"), state = join(dir, "state"), list = join(dir, "panes.json");
  const herdr = write(join(dir, "herdr"), `#!/bin/sh\nif [ "$1 $2" = "pane list" ]; then cat "${list}"; else echo "$@" >> "${log}"; fi\n`, 0o755);
  const more = { HERDR_BIN_PATH: herdr, HERDR_PLUGIN_ID: "tarumzu.showcase", HERDR_PLUGIN_STATE_DIR: state, HERDR_TAB_ID: "w1:t1", HERDR_PANE_ID: "w1:p1" };
  const open = () => { const r = spawnSync(process.execPath, [SCRIPT, "open"], { env: env(more), encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  const panes = (...ids: string[]) => write(list, JSON.stringify({ result: { panes: ids.map(id => ({ pane_id: id, tab_id: "w1:t1" })) } }));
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

test("a file is typed into the agent's pane, without Enter, unless it waits for an answer", { skip: WINDOWS }, async t => {
  const dir = folder(), project = join(dir, "my project"), log = join(dir, "log"), list = join(dir, "panes.json"), file = write(join(project, "one.png"), png(4, 4));
  const herdr = write(join(dir, "herdr"), `#!/bin/sh\nif [ "$1 $2" = "pane list" ]; then cat "${list}"; else printf '<%s>' "$@" >> "${log}"; echo >> "${log}"; fi\n`, 0o755);
  const panes = (status: string, agent: string | null) => write(list, JSON.stringify({ result: { panes: [
    { pane_id: "w1:p1", tab_id: "w1:t1", cwd: project }, { pane_id: "w1:p2", tab_id: "w1:t1", cwd: project }, { pane_id: "w1:p3", tab_id: "w1:t1", cwd: project, agent, agent_status: status }, { pane_id: "w2:p4", tab_id: "w1:t2", cwd: project, agent: "codex", agent_status: "idle" }] } }));
  panes("blocked", "claude");
  const v = start(project, join(dir, "state"), { HERDR_BIN_PATH: herdr, HERDR_TAB_ID: "w1:t1", HERDR_PANE_ID: "w1:p2", HERDR_PLUGIN_CONTEXT_JSON: JSON.stringify({ focused_pane_id: "w1:p1" }) });
  t.after(() => v.child.kill());
  await v.shows(/one\.png/);
  v.type("a");
  await v.shows(/waiting for an answer/);
  assert.equal(read(log), "");
  panes("idle", "claude");
  v.type("a");
  const path = file.replaceAll(" ", "\\ ");
  assert.ok(await until(() => read(log).includes("focus")), read(log));
  assert.equal(read(log), `<pane><send-text><w1:p3><\x1b[200~${path} \x1b[201~\x1b[200~(one.png) \x1b[201~>\n<agent><focus><w1:p3>\n`);
  write(log, "");
  panes("unknown", null); // no agent: the shell that was used last
  v.type("a");
  assert.ok(await until(() => read(log)));
  await sleep(300);
  assert.equal(read(log), `<pane><send-text><w1:p1><${path} >\n`);
});

test("a picture that was made again can be compared with what it was", async t => {
  const dir = folder(), project = join(dir, "project"), file = write(join(project, "one.png"), png(40, 20));
  utimesSync(file, 1.7e9, 1.7e9);
  const state = join(dir, "state"), v = start(project, state), cached = () => readdirSync(join(state, "cache")).filter(f => /^[0-9a-z]+-1700000000-\d+\.png$/.test(f)).length;
  t.after(() => v.child.kill());
  await v.shows(/40×20/);
  assert.ok(await until(cached));
  await sleep(1000); // the watcher takes a moment to start
  v.type("");
  write(file, png(60, 30));
  await v.shows(/version 2 \/ 2/i);
  await v.shows(/60×30/);
  v.type("\x1b[D "); // Space does nothing here, but draws again before the picture is ready
  await v.shows(/version 1 \/ 2[\s\S]*40×20/i);
  assert.ok(await until(() => readdirSync(join(state, "cache")).some(f => /-1700000000-\d+\.v\.png\.\d+x\d+/.test(f))), "the earlier picture wasn't drawn");
  v.type("\x1b[C");
  await v.shows(/version 2 \/ 2[\s\S]*60×30/i);
});
