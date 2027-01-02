// The app's view, in the stand-in for Herdr of herdr-app.ts.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, utimesSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { typed } from "../herdr-app/src/common.ts";
import { App } from "./herdr-app.ts";
import { WINDOWS, pdf, png, read, until, wav, write, writeAt } from "./helpers.ts";

/** A project with some pictures, the last one the newest, each as wide as its place in the list says. */
async function pictures(...names: string[]) {
  const app = new App();
  names.forEach((name, i) => app.make(name, png(100 + i, 50), 60 * (names.length - i)));
  await app.open();
  await app.lists(...names.map((name, i) => `${i === names.length - 1 ? ">" : ""}${name.split("/").at(-1)}`).reverse());
  await app.until(() => app.about.includes(`${99 + names.length}×50`));
  return app;
}
/** One picture that was made that many times, so all but the last are its earlier versions. */
async function remade(times: number) {
  const app = await pictures("other.png", "a.png");
  for (let n = 2; n <= times; n++) {
    app.make("a.png", png(200 + n, 50), 50 - 3 * n);
    await app.until(() => app.about.includes(`${200 + n}×50`));
  }
  return app;
}
const captions = (app: App) => app.preview.all().filter(e => e.calls.h?.[0] === 20).map(e => e.text);

test("the newest file is shown, and a new one takes its place", async () => {
  const app = await pictures("one.png", "sub/two.png");
  assert.match(app.about, /two\.png 101×50 · .* · 1 min ago/);
  app.make("three.png", png(60, 30));
  await app.lists(">three.png", "two.png", "one.png");
  await app.until(() => /60×30 · .* · just now/.test(app.about));
  app.remove("three.png");
  await app.lists(">two.png", "one.png");
});

test("a name that may be cut short is there in full where the pointer rests on it", async () => {
  const long = "com.example.game.MessageWindowKt.LongMessagePreview.component_W411dp_ja_WITH_BACKGROUND.png";
  const full = "com.example.game.MessageWindowKt.LongMessagePreview.\ncomponent_W411dp_ja_WITH_BACKGROUND.png";
  const app = await pictures("one.png", "two.png", `out/shots/${long}`), slashed = (path: string) => path.replaceAll("\\", "/");
  const says = (id: string) => app.find(id).calls.tooltip?.[0] as string | undefined, row = (file: string) => says(`row-${slashed(file)}`);
  assert.equal(row(join(app.project, "one.png")), "one.png");
  assert.equal(row(join(app.project, "out/shots", long)), `${full}\nout/shots`);
  assert.equal(says("name"), `${full}\nout/shots`);
  assert.equal(says("project")?.replaceAll("\n", ""), slashed(app.project));
  const elsewhere = join(app.dir, "elsewhere");
  await ask(app, write(join(elsewhere, "given.png"), png(80, 40)));
  await app.until(() => says("name")?.startsWith("given.png\n"));
  assert.equal(says("name")?.replaceAll("\n", ""), `given.png${slashed(elsewhere)}`);
  // Compared pictures have theirs above them.
  await app.until(() => app.has("compare"));
  await app.click("compare");
  await app.click(`tick-${slashed(join(app.project, "out/shots", long))}`);
  await app.until(() => captions(app).length === 2);
  assert.deepEqual(app.preview.all().filter(e => e.calls.h?.[0] === 20).map(e => e.calls.tooltip?.[0]), [full, "given.png"]);
  // In a narrow pane the project isn't named.
  app.screen.on.on_size_change!({ width: 320, height: 700 }, app.cx);
  await app.drawn();
  assert.equal(app.find("project").text, "");
  assert.equal(says("project"), undefined);
});

test("a file that is made while the folder is looked at isn't missed", async () => {
  const app = new App();
  app.make("one.png", png(40, 20), 60);
  app.hold(/^scan/);
  await app.open();
  await app.waits(/^scan/);
  app.hold(/^full/); // the look at the folder is over, and nothing has been drawn of it
  await app.release(/^scan/);
  app.make("two.png", png(50, 30));
  await app.lists(">two.png", "one.png");
});

test("what is chosen by hand stays, until Latest is on again", async () => {
  const app = await pictures("one.png", "two.png");
  await app.key("down", "down", "down"); // it stops at the last one
  await app.lists("two.png", ">one.png");
  app.make("three.png", png(60, 30));
  await app.lists("three.png", "two.png", ">one.png");
  await app.click("follow");
  await app.lists(">three.png", "two.png", "one.png");
  await app.click(`row-${join(app.project, "two.png").replaceAll("\\", "/")}`);
  await app.lists("three.png", ">two.png", "one.png");
  await app.key("k");
  await app.lists(">three.png", "two.png", "one.png");
});

test("only the files of one kind are listed, if that is asked for", async () => {
  const app = await pictures("one.png");
  app.make("notes.md", "# Notes\nto read", 10);
  await app.lists(">notes.md", "one.png");
  await app.until(() => /to read/.test(app.preview.text));
  assert.deepEqual(["all", "image", "sound", "video", "doc", "other"].filter(id => app.has(`filter-${id}`)), ["all", "image", "doc"]);
  await app.click("filter-image");
  await app.lists(">one.png");
  app.make("more.md", "more");
  await app.key("x"); // nothing to tick
  await until(() => false, 600);
  await app.lists(">one.png");
  await app.click("filter-all");
  await app.lists(">more.md", "notes.md", "one.png");
});

test("only what is chosen last is shown, however long the others take", async () => {
  const app = await pictures("one.png", "two.png", "three.png");
  app.hold(/^full .*(one|two)\.png/);
  await app.key("down");
  assert.match(app.preview.text, /Loading/);
  await app.waits(/two\.png/);
  await app.key("down");
  await app.waits(/one\.png/);
  await app.release(/one\.png/);
  await app.until(() => app.about.includes("100×50"));
  const [shown] = app.preview.pictures;
  await app.release();
  await until(() => false, 300);
  assert.match(app.about, /one\.png 100×50/);
  assert.deepEqual(app.preview.pictures, [shown]);
});

test("the preview says why there is nothing to see", async () => {
  const app = new App();
  await app.open();
  await app.until(() => /Nothing here yet/.test(app.preview.text));
  app.make("broken.png", "not a picture", 30);
  await app.until(() => /Couldn't preview this file/.test(app.preview.text));
  app.make("game.apk", "PK", 10);
  await app.until(() => /^game\.apk 2 B/.test(app.preview.text));
  app.remove("game.apk");
  app.remove("broken.png");
  await app.until(() => /Nothing here yet/.test(app.preview.text));
  assert.equal(app.rows.length, 0);
});

test("another project takes the place of the one before, and its files don't come back", async () => {
  const app = await pictures("one.png"), other = join(app.dir, "other");
  write(join(other, ".git/HEAD"), "ref: refs/heads/main\n");
  write(join(other, "theirs.png"), png(70, 35));
  app.hold(/^scan .*project/);
  app.make("two.png", png(60, 30));
  await app.waits(/^scan/);
  app.panes[0]!.cwd = other;
  app.cx.notify();
  await app.until(() => app.view.root?.endsWith("other"));
  app.hold(/^scan .*other/);
  await app.release(/project/); // the late answer about the project before
  await app.waits(/^scan .*other/);
  app.cx.notify();
  await app.drawn();
  assert.match(app.preview.text, /Looking for files/);
  assert.equal(app.rows.length, 0);
  await app.release();
  await app.lists(">theirs.png");
  app.machine = "elsewhere";
  app.cx.notify();
  await app.until(() => /another machine/.test(app.preview.text));
  assert.equal(app.rows.length, 0);
});

/** As `open` does it, in the order of its arguments. */
async function ask(app: App, ...names: string[]) {
  const box = join(app.home, "data/showcase/open"), watch = () => app.watched.get(box.replaceAll("\\", "/"))?.tell;
  write(join(box, "t1"), names.map(name => `${resolve(app.project, name).replaceAll("\\", "/")}\n`).join(""));
  await app.until(watch);
  watch()!([join(box, "t1")]);
}

test("a file that an agent asks to show is shown, wherever it is, until there is a newer one", async () => {
  const app = await pictures("one.png", "two.png"), file = write(join(app.dir, "elsewhere/given.png"), png(80, 40)), at = Date.now() / 1000 - 90;
  utimesSync(file, at, at); // between the two
  assert.equal(app.has("order"), false); // there is nothing to choose yet
  await app.key("down");
  await ask(app, file);
  await app.lists("two.png", ">given.png", "one.png");
  await app.until(() => app.view.listScroll.at === 1);
  const later = Date.now() / 1000 + 5;
  utimesSync(write(join(app.project, "three.png"), png(60, 30)), later, later);
  app.changed("three.png");
  await app.lists(">three.png", "two.png", "given.png", "one.png"); // it is followed again from here on
});

test("with what was shared first, the last of those is followed and not the newest file", async () => {
  const app = await pictures("one.png", "two.png", "three.png", "four.png"), saved = join(app.home, "data/showcase/order");
  await ask(app, "two.png");
  await app.lists("four.png", "three.png", ">two.png", "one.png");
  assert.match(app.find("order").text, /^Last updated Shared first$/);
  const on = (app: App) => ["updated", "shared"].filter(id => app.find(`order-${id}`).calls.bg?.[0] === "#selected");
  assert.deepEqual(on(app), ["updated"]);

  await app.click("order-shared");
  assert.deepEqual(on(app), ["shared"]);
  await app.lists(">two.png", "four.png", "three.png", "one.png");
  await ask(app, "one.png", "three.png");
  await app.lists(">one.png", "three.png", "two.png", "four.png");
  const later = Date.now() / 1000 + 5;
  utimesSync(write(join(app.project, "five.png"), png(60, 30)), later, later);
  app.changed("five.png");
  await app.lists(">one.png", "three.png", "two.png", "five.png", "four.png");
  await app.key("down"); // and not that one any more, when it is chosen by hand
  await app.click("order-updated");
  await app.lists("five.png", "four.png", ">three.png", "two.png", "one.png");
  assert.equal(app.view.listScroll.at, 2); // it stays in sight
  await app.click("follow");
  await app.lists(">five.png", "four.png", "three.png", "two.png", "one.png");
  await app.click("order-shared");
  await app.lists(">one.png", "three.png", "two.png", "five.png", "four.png");
  app.remove("one.png");
  await app.lists(">three.png", "two.png", "five.png", "four.png");
  await app.until(() => read(saved).trim() === "shared");
  await app.close();

  const again = new App();
  write(join(again.home, "data/showcase/order"), read(saved));
  for (const [i, name] of ["one.png", "two.png"].entries()) again.make(name, png(100 + i, 50), 60 * (2 - i));
  await again.open();
  await again.lists(">two.png", "one.png"); // nothing is shared yet: the newest
  again.make("three.png", png(60, 30));
  await again.lists(">three.png", "two.png", "one.png");
  await ask(again, "one.png");
  await again.lists(">one.png", "three.png", "two.png");
  assert.deepEqual(on(again), ["shared"]);
});

test("the newest file is followed, also if it is elsewhere", async () => {
  const app = await pictures("one.png"), file = write(join(app.dir, "elsewhere/given.png"), png(80, 40)), at = (s: number) => Date.now() / 1000 + s;
  utimesSync(file, at(-300), at(-300));
  await ask(app, file);
  await app.lists("one.png", ">given.png");
  utimesSync(write(join(app.project, "two.png"), png(60, 30)), at(5), at(5));
  app.changed("two.png");
  await app.lists(">two.png", "one.png", "given.png");
  utimesSync(write(file, png(90, 45)), at(10), at(10)); // it isn't watched, but looked at with the others
  app.changed("two.png");
  await app.lists(">given.png", "two.png", "one.png");
});

test("what is made in a worktree comes up in its project, but not the copies that are there", async () => {
  const app = await pictures("one.png"), at = ".claude/worktrees/w", hour = Date.now() / 1000 - 3600;
  utimesSync(write(join(app.project, at, ".git"), "gitdir: ../../../.git/worktrees/w\n"), hour, hour);
  app.make(`${at}/old.png`, png(30, 15), 3600); // as it was checked out
  app.make(`${at}/one.png`, png(100, 50)); // the same as the project's, and newer
  app.make("three.png", png(50, 25), 5);
  await app.lists(">three.png", "one.png");
  app.make(`${at}/art/two.png`, png(60, 30), -5);
  await app.lists(">two.png", "three.png", "one.png"); // nobody asked for it
  await app.until(() => app.about.includes("60×30"));
  app.make(`${at}/art/two.png`, png(90, 45), -10);
  await app.until(() => app.screen.text.includes("90×45"));
  app.panes[0]!.cwd = join(app.project, at); app.cx.notify(); // a terminal in the worktree
  await app.lists(">two.png", "one.png", "old.png");
  app.make(`${at}/art/four.png`, png(40, 20), -20);
  await app.lists(">four.png", "two.png", "one.png", "old.png");
  app.make(`${at}/art/five.png`, png(41, 20), -30); // the first may be found by a look that was due anyway
  await app.lists(">five.png", "four.png", "two.png", "one.png", "old.png");
});

test("what is made in a worktree while Git writes there comes up once that is done", async () => {
  const app = await pictures("one.png"), at = join(app.project, ".claude/worktrees/w"), now = Date.now() / 1000;
  writeAt(join(at, ".git"), "gitdir: ../../../.git/worktrees/w\n", now - 3600);
  write(join(app.project, ".git/worktrees/w/commondir"), "../..\n");
  const lock = write(join(app.project, ".git/worktrees/w/index.lock"), "");
  writeAt(join(at, "two.png"), png(60, 30), now + 5);
  app.make("three.png", png(50, 25), 5); // it looks once for this, and finds both
  await app.lists(">three.png", "one.png");
  rmSync(lock); // nobody tells of that
  await app.lists(">two.png", "three.png", "one.png");
});

test("a file that was shown from a folder that is left out goes with it, and comes back with it", async () => {
  const app = await pictures("one.png"), tree = "node_modules/w";
  await ask(app, app.make(`${tree}/art/two.png`, png(60, 30)));
  await app.lists(">two.png", "one.png");
  await app.until(() => app.about.includes("60×30"));
  rmSync(join(app.project, tree), { recursive: true });
  app.changed(tree); // only the folder is reported
  await app.lists(">one.png");
  assert.ok(!app.has("order")); // nothing shared is left
  app.make(`${tree}/art/two.png`, png(61, 30), -5); // made again, by a build
  await app.lists(">two.png", "one.png");
  await app.until(() => app.about.includes("61×30"));
});

test("files that are gone don't push out those that were shown before them", async () => {
  const app = await pictures("one.png"), kept = write(join(app.dir, "elsewhere/kept.png"), png(80, 40)), tree = "node_modules/w", soon = Date.now() / 1000 + 5;
  await ask(app, kept);
  await app.until(() => app.rows.length === 2);
  await ask(app, ...Array.from({ length: 19 }, (_, i) => app.make(`${tree}/${i}.png`, png(60, 30))));
  await app.until(() => app.rows.length === 21);
  rmSync(join(app.project, tree), { recursive: true });
  app.changed(tree);
  await app.until(() => app.rows.length === 2);
  const last = write(join(app.dir, "elsewhere/last.png"), png(81, 40));
  utimesSync(last, soon, soon);
  await ask(app, last);
  await app.until(() => app.about.includes("81×40"));
  assert.deepEqual([...app.rows].sort(), [">last.png", "kept.png", "one.png"]);
  await app.click("order-shared");
  app.make(`${tree}/0.png`, png(60, 30));
  await app.lists(">last.png", "0.png", "kept.png", "one.png"); // back in its place
});

test("a file that is shown again isn't hidden by an older answer", async () => {
  const app = await pictures("one.png"), file = write(join(app.dir, "elsewhere/given.png"), png(80, 40)), soon = Date.now() / 1000 + 5;
  await ask(app, file);
  await app.until(() => app.rows.length === 2);
  rmSync(file);
  app.changed("one.png");
  await app.lists(">one.png");
  const run = app.exec.bind(app);
  let asked = false, answer = () => {};
  const late = new Promise<void>(go => { answer = go; });
  app.exec = async (program, args, timeout) => {
    const ran = await run(program, args, timeout);
    if (args.includes("facts") && !asked) { asked = true; await late; }
    return ran;
  };
  app.make("two.png", png(60, 30));
  await app.until(() => asked); // it was looked for, and wasn't there
  utimesSync(write(file, png(81, 40)), soon, soon);
  await ask(app, file, file); // twice, as the same request in the same second would pass for the one before
  await app.lists(">given.png", "one.png");
  answer();
  await app.lists(">given.png", "two.png", "one.png");
});

test("a file isn't missed that is made while another project comes in", async () => {
  const app = await pictures("one.png"), other = join(app.dir, "other"), there = /^scan .*other/;
  write(join(other, ".git/HEAD"), "ref: refs/heads/main\n");
  write(join(other, "theirs.png"), png(70, 35));
  app.hold(/^scan/);
  app.make("two.png", png(60, 30));
  await app.waits(/^scan/); // what changed is being looked at
  app.panes[0]!.cwd = other; app.cx.notify();
  await app.until(() => app.view.root?.endsWith("other"));
  await app.release(/^scan/);
  await app.waits(there);
  await app.release(there);
  await app.lists(">theirs.png");
  const late = write(join(other, "late.png"), png(40, 20)), soon = Date.now() / 1000 + 5; // after the scan, and nobody watched yet
  utimesSync(late, soon, soon);
  await app.release();
  await app.lists(">late.png", "theirs.png");
});

test("what was shared belongs to its project, and is there again with it", async () => {
  const app = await pictures("one.png", "two.png"), other = join(app.dir, "other"), file = write(join(app.dir, "elsewhere/given.png"), png(80, 40));
  write(join(other, ".git/HEAD"), "ref: refs/heads/main\n");
  write(join(other, "theirs.png"), png(70, 35));
  const old = write(join(other, "old.png"), png(71, 35)), go = (to: string) => { app.panes[0]!.cwd = to; app.cx.notify(); };
  utimesSync(old, 1.7e9, 1.7e9);
  await ask(app, "one.png", file);
  await app.until(() => app.has("order"));
  await app.click("order-shared");
  await app.lists(">one.png", "given.png", "two.png");
  go(other);
  await app.lists(">theirs.png", "old.png");
  assert.equal(app.has("order"), false);
  go(app.project);
  await app.lists(">one.png", "given.png", "two.png");
  await ask(app, old); // an agent in the other project
  await app.lists(">old.png", "one.png", "given.png", "two.png");
  go(other);
  await app.lists(">old.png", "theirs.png");
});

test("a file that an agent asks for but that doesn't exist changes nothing", async () => {
  const app = await pictures("one.png", "two.png");
  await ask(app, "one.png");
  await app.until(() => app.has("order"));
  await app.click("order-shared");
  await app.lists(">one.png", "two.png");
  app.hold(/^facts .*gone/);
  await ask(app, "gone.png");
  await app.waits(/^facts .*gone/);
  app.make("three.png", png(60, 30));
  await app.lists(">one.png", "three.png", "two.png");
  await app.release();
  await ask(app, "gone.png", "two.png");
  await app.lists(">two.png", "one.png", "three.png");
});

test("the order that was kept counts, however late it is known", async () => {
  const app = new App();
  write(join(app.home, "data/showcase/order"), "shared\n");
  app.make("one.png", png(40, 20), 60);
  app.hold(/^setting .*order/);
  await app.open();
  await app.waits(/^setting .*order/);
  await app.lists(">one.png");
  await ask(app, "one.png");
  await app.until(() => app.has("order"));
  const later = Date.now() / 1000 + 5;
  utimesSync(write(join(app.project, "two.png"), png(60, 30)), later, later);
  app.changed("two.png");
  await app.lists(">two.png", "one.png");
  await app.release();
  await app.lists(">one.png", "two.png");
});

test("the order is one of the files that the filter leaves", async () => {
  const app = await pictures("one.png", "two.png");
  app.make("old.md", "old", 300);
  app.make("new.md", "new", 200);
  await app.until(() => app.rows.length === 4);
  await ask(app, "old.md");
  await app.until(() => app.has("order"));
  await app.click("order-shared");
  await app.lists(">old.md", "two.png", "one.png", "new.md");
  await app.click("filter-image");
  await app.lists(">two.png", "one.png");
  await app.click("filter-doc");
  await app.lists(">old.md", "new.md");
});

// ---- comparing

test("up to four pictures are compared, and a fifth box does nothing", async () => {
  const app = await pictures("e.png", "d.png", "c.png", "b.png", "a.png"), tick = (name: string) => `tick-${join(app.project, name).replaceAll("\\", "/")}`;
  assert.ok(!app.has(tick("a.png")));
  await app.click("compare");
  await app.lists(">a.png ✓", "b.png", "c.png", "d.png", "e.png");
  assert.match(app.preview.text, /Tick pictures in the list/);
  for (const name of ["b.png", "c.png", "d.png"]) await app.click(tick(name));
  await app.lists("a.png ✓", "b.png ✓", "c.png ✓", ">d.png ✓", "e.png");
  await app.until(() => app.preview.pictures.length === 4);
  assert.deepEqual(captions(app), ["d.png", "c.png", "b.png", "a.png"]); // the newest last
  assert.match(app.preview.text, /Up to 4/);
  assert.ok(app.find(tick("e.png")).calls.cursor_not_allowed);
  await app.click(tick("e.png"));
  await app.lists("a.png ✓", "b.png ✓", "c.png ✓", ">d.png ✓", "e.png");
  await app.key("down", "x"); // the key neither
  await app.lists("a.png ✓", "b.png ✓", "c.png ✓", "d.png ✓", ">e.png");
  await app.click(tick("b.png"));
  await app.click(tick("e.png"));
  await app.lists("a.png ✓", "b.png", "c.png ✓", "d.png ✓", ">e.png ✓");
  await app.key("s");
  await app.lists("a.png", "b.png", "c.png", "d.png", ">e.png");
  await app.until(() => app.preview.pictures.length === 1);
});

test("compared pictures move together, but not by one that fits", async () => {
  const app = new App();
  app.make("tall.png", png(1000, 1000), 30);
  app.make("flat.png", png(1000, 200), 60);
  await app.open();
  await app.until(() => app.about.includes("1000×1000"));
  await app.key("s", "down", "x");
  await app.until(() => app.preview.pictures.length === 2);
  const shown = () => app.preview.all().filter(e => e.id.startsWith("preview-pick-")), at = (n: number, side: string) => Number(shown()[n]!.kids.filter(kid => typeof kid !== "string").find(kid => kid.tag === "image")!.calls[side]![0]);
  const [flat, tall] = [0, 1], fits = (n: number) => at(n, "w") <= Number(shown()[n]!.calls.w![0]) && at(n, "h") <= Number(shown()[n]!.calls.h![0]);
  assert.deepEqual([at(tall, "w") === at(tall, "h"), at(flat, "w") > at(flat, "h")], [true, true]);
  for (let i = 0; i < 99 && fits(tall); i++) { // bit by bit
    app.find(shown()[tall]!.id).on.on_scroll_wheel!({ delta: { x: 0, y: 10 }, modifiers: { control: true }, position: { x: 0, y: 0 }, local_position: { x: 100, y: 100 }, bounds: { width: Number(shown()[tall]!.calls.w![0]) } }, app.cx);
    await app.drawn();
  }
  assert.deepEqual([fits(tall), fits(flat)], [false, true]);
  await app.drag(shown()[tall]!.id, [100, 100], [100, 40]);
  const top = at(tall, "top"), scale = at(tall, "w");
  await app.drag(shown()[flat]!.id, [100, 100], [120, 90], [130, 80]);
  assert.deepEqual([at(tall, "top"), at(tall, "w")], [top, scale]); // it was no click either
  await app.drag(shown()[tall]!.id, [100, 40], [100, 100]);
  assert.notEqual(at(tall, "top"), top);
});

test("while comparing, a new file neither takes over nor ends it, and one that is gone does without", async () => {
  const app = await pictures("one.png", "two.png");
  await app.key("s", "down", "x");
  await app.lists("two.png ✓", ">one.png ✓");
  app.make("new.png", png(60, 30));
  await app.lists("new.png", "two.png ✓", ">one.png ✓");
  app.make("one.png", png(90, 45), 20); // made again: the picture that is compared is the new one
  await app.until(() => app.about.includes("90×45"));
  await app.until(() => captions(app).join() === "two.png,one.png");
  app.remove("two.png");
  await app.lists("new.png", ">one.png ✓", "  Version 1");
});

test("the earlier versions of a picture are listed below it while comparing, each with its own box", async () => {
  const app = await remade(3);
  await app.lists(">a.png", "other.png");
  await app.until(() => /Version 3 \/ 3/.test(app.preview.text));
  await app.key("left");
  await app.until(() => /Version 2 \/ 3/.test(app.preview.text) && app.about.includes("202×50"));
  await app.click("compare"); // starts with what is shown, and the file as it is now
  await app.lists("a.png ✓", ">  Version 2 ✓", "  Version 1", "other.png");
  await app.until(() => app.preview.pictures.length === 2);
  assert.match(captions(app).join(), /^Version 2 · [^,]+,Now$/);
  await app.until(() => app.find("list").pictures.length === 4); // a small picture in each row
  await app.key("down", "x");
  await app.lists("a.png ✓", "  Version 2 ✓", ">  Version 1 ✓", "other.png");
  assert.match(captions(app).join(), /^Version 1 · [^,]+,Version 2 · [^,]+,Now$/);
  await app.key("up", "up", "x");
  await app.lists(">a.png", "  Version 2 ✓", "  Version 1 ✓", "other.png");
  await app.key("down", "down", "down", "x");
  await app.until(() => /other\.png,a\.png · Version 1/.test(captions(app).join()));
  await app.key("s");
  await app.lists("a.png", ">other.png");
  await app.key("s"); // again, with nothing left to draw for the list
  await app.lists("a.png", "  Version 2", "  Version 1", ">other.png ✓");
});

test("a key ticks the row that is highlighted, also while its file still loads", async () => {
  const app = await remade(2);
  await app.key("down");
  await app.lists("a.png", ">other.png");
  await app.until(() => app.about.includes("100×50"));
  await app.key("s");
  await app.lists("a.png", "  Version 1", ">other.png ✓");
  app.hold(/^full .*a\.png/);
  await app.key("up"); // version 1, whose file isn't loaded yet
  await app.lists("a.png", ">  Version 1", "other.png ✓");
  await app.key("x");
  await app.lists("a.png", ">  Version 1 ✓", "other.png ✓");
  await app.release();
  await app.until(() => app.preview.pictures.length === 2);
  await app.lists("a.png", ">  Version 1 ✓", "other.png ✓");
});

test("a version stays chosen when its file is made again, and one with a tick stays in the list", async () => {
  const app = await remade(3);
  await app.key("s");
  await app.lists(">a.png ✓", "  Version 2", "  Version 1", "other.png");
  await app.key("down");
  await app.lists("a.png ✓", ">  Version 2", "  Version 1", "other.png");
  app.make("a.png", png(300, 50), 30);
  await app.lists("a.png ✓", "  Version 3", ">  Version 2", "  Version 1", "other.png");
  await app.key("down", "x");
  for (let n = 1; n <= 9; n++) { // more than are kept
    app.make("a.png", png(300 + n, 50), 30 - 3 * n);
    await app.until(() => app.about.includes(`${300 + n}×50`));
  }
  await app.until(() => app.rows.length === 13 && app.rows.at(-2) === ">  Version 1 ✓"); // the newest ten, and this one
});

test("the earlier versions can be seen if the file is broken now", async () => {
  const app = await remade(2);
  app.make("a.png", "half a picture", 20);
  await app.until(() => /Couldn't preview/.test(app.preview.text));
  await app.key("s");
  await app.lists(">a.png ✓", "  Version 2", "  Version 1", "other.png");
  await app.key("down");
  await app.lists("a.png ✓", ">  Version 2", "  Version 1", "other.png");
  await app.until(() => app.preview.pictures.length === 1);
  assert.match(app.preview.text, /Version 2|Tick pictures/);
});

// ---- the rest of what can be shown

test("a picture is zoomed and moved, and another one starts as large as fits", async () => {
  const app = new App(), scale = () => app.find("zoom").text;
  app.make("one.png", png(100, 50), 60);
  app.make("two.png", png(1000, 500), 30);
  await app.open();
  await app.until(() => app.about.includes("1000×500"));
  const fits = scale();
  assert.equal(fits, "40%");
  await app.key("+");
  assert.equal(scale(), "50%");
  await app.key("0");
  assert.equal(scale(), fits);
  await app.key("space");
  assert.equal(scale(), "100%");
  const at = () => app.preview.all().find(e => e.tag === "image")!.calls.left![0] as number, before = at();
  const view = app.preview.all().find(e => e.id.startsWith("preview-"))!, e = (x: number) => ({ position: { x, y: 0 }, pressed_button: "left" });
  view.on.on_mouse_down!(e(0), app.cx);
  view.on.on_mouse_move!(e(40), app.cx);
  view.on.on_click!(e(40), app.cx); // the end of a drag isn't a click
  await app.drawn();
  assert.equal(at(), before + 40);
  assert.equal(scale(), "100%");
  await app.key("down");
  await app.until(() => app.about.includes("100×50"));
  await app.key("up");
  await app.until(() => app.about.includes("1000×500"));
  assert.equal(scale(), fits);
});

test("pages are turned as fast as the keys come", async () => {
  const app = new App();
  app.make("three.pdf", pdf(3));
  await app.open();
  await app.until(() => /1 \/ 3/.test(app.preview.text));
  app.hold(/^page/);
  await app.key("right");
  await app.key("right", "right", "right"); // there are no more
  await app.waits(/ 3$/);
  await app.release(/ 3$/);
  await app.until(() => /3 \/ 3/.test(app.preview.text));
  await app.release();
  await until(() => false, 300);
  assert.match(app.preview.text, /3 \/ 3/);
  await app.key("left");
  await app.until(() => /2 \/ 3/.test(app.preview.text));
});

test("a sound plays from where it is asked to, and a new file waits until it is over", async () => {
  const app = new App();
  app.make("song.wav", wav(20), 30);
  await app.open();
  await app.until(() => app.has("play"));
  assert.deepEqual(app.did, []); // not by itself
  await app.key("right", "right", "left"); // 5 seconds each
  await app.click("play");
  await app.until(() => app.did.join() === "play song.wav 5");
  assert.match(app.preview.text, /0:0[56] 0:20/);
  app.make("new.png", png(60, 30), 10);
  await app.lists("new.png", ">song.wav");
  app.view.seekBar.heard.change!(0.5, app.cx);
  await app.drawn();
  assert.match(app.preview.text, /0:10 0:20/);
  app.view.seekBar.heard.release!(0.5, app.cx);
  await app.until(() => app.did.slice(1).toSorted().join() === "play song.wav 10,stop 1");
  await app.click("play");
  await app.until(() => app.did.at(-1) === "stop 2");
  await app.lists("new.png", ">song.wav"); // it was stopped by hand, so nothing jumps
  app.make("newer.png", png(50, 25));
  await app.lists(">newer.png", "new.png", "song.wav");
});

test("a sound stops when something else is chosen, and at its end the newest file is shown", async () => {
  const app = new App();
  app.make("other.wav", wav(4), 60);
  app.make("song.wav", wav(1), 30);
  await app.open();
  await app.until(() => app.has("play"));
  await app.key("space");
  app.make("new.png", png(60, 30));
  await app.lists("new.png", ">song.wav", "other.wav");
  await app.lists(">new.png", "song.wav", "other.wav");
  await app.key("down", "down");
  await app.until(() => app.has("play"));
  app.hold(/^play/);
  await app.key("space");
  await app.waits(/^play/);
  await app.key("up"); // before the player has started
  await app.release();
  await app.until(() => app.did.at(-1) === "stop 2");
});

test("the volume is one for all sounds, and is still there the next time", async () => {
  const app = new App(), saved = join(app.home, "data/showcase/volume");
  app.make("song.wav", wav(4));
  await app.open();
  await app.until(() => app.has("play"));
  await app.key("-", "-");
  await app.until(() => /80/.test(read(saved)));
  await app.click("mute");
  await app.until(() => read(saved).startsWith("0"));
  await app.click("mute");
  await app.until(() => /^0\.\d/.test(read(saved)));
  await app.close();
  const again = new App();
  write(join(again.home, "data/showcase/volume"), read(saved));
  again.make("song.wav", wav(4));
  await again.open();
  await again.until(() => again.has("play"));
  await again.until(() => again.view.volumeBar.value() === 80);
});

test("a file is handed to the agent as if it was dropped, and nothing is sent", async () => {
  const app = await pictures("a picture.png");
  app.clipboard = "a text of mine";
  await app.click("hand");
  assert.equal(app.focus, "agent");
  const path = join(app.project, "a picture.png");
  await app.until(() => app.clipboard === "a text of mine");
  // The path alone is taken for the picture. Which file that is follows.
  assert.deepEqual(app.pasted.splice(0), [["agent", WINDOWS ? `"${path}" ` : `${path.replaceAll(" ", "\\ ")} `], ["agent", "(a picture.png) "]]);
  Object.assign(app.panes[0]!, { status: null, program: { agent: null } }); // a shell has no use for that
  await app.key("a");
  await app.until(() => app.clipboard === "a text of mine");
  assert.equal(app.pasted.splice(0).length, 1);
  app.panes[0]!.status = "blocked"; // the path could answer what it asks
  await app.key("a");
  assert.equal(app.pasted.length, 0);
  assert.match(app.notes.at(-1)!, /waiting for an answer/);
  app.panes[0]!.terminal = null;
  app.cx.notify();
  await app.until(() => !app.has("hand"));
});

test("what happens while a file is on its way to the agent neither goes wrong nor gets lost", async () => {
  const app = await pictures("two.png", "one.png"), agent = app.panes[0]!, path = (name: string) => typed(join(app.project, name), WINDOWS)!;
  const got = async () => { await app.until(() => app.clipboard === "mine"); return app.pasted.splice(0).map(([pane, text]) => { assert.equal(pane, "agent"); return text; }); };
  const first = async (...keys: string[]) => { app.clipboard = "mine"; await app.key(...keys); await app.until(() => app.pasted.length === 1); };
  await first("a", "a", "down", "a"); // twice the same, and another one
  assert.deepEqual(await got(), [path("one.png"), "(one.png) ", path("two.png"), "(two.png) "]);

  app.panes.push({ ...agent, pane: "shell", terminal: "2", status: null, program: { agent: null } });
  await first("a");
  app.focus = "shell"; // the person goes on there
  assert.deepEqual(await got(), [path("two.png"), "(two.png) "]);
  assert.equal(app.focus, "shell");
  app.panes.pop();
  app.focus = "agent";

  await first("a");
  agent.status = "blocked"; // it asks something meanwhile
  assert.deepEqual(await got(), [path("two.png")]);
  agent.status = "idle";
  assert.deepEqual(app.notes, []);

  await first("a");
  app.clipboard = undefined; // a picture was copied
  await sleep(700);
  assert.deepEqual([app.pasted.splice(0).length, app.clipboard], [1, undefined]);

  await app.key("m");
  await app.drag("preview-picture", [100, 200], [200, 300]);
  await first("a");
  agent.status = "blocked";
  assert.deepEqual(await got(), [path("two.png")]);
  assert.match(app.notes.splice(0).join(), /Couldn't hand/); // the part is what was meant
  agent.status = "idle";

  await first("a", "up", "a");
  app.panes.shift(); // it is closed
  await app.until(() => app.notes.length);
  await sleep(500);
  app.panes.unshift(agent);
  app.pasted = [];
  await first("a");
  assert.deepEqual(await got(), [path("one.png"), "(one.png) "]);
});

test("a part of a picture is marked, and the agent is told where it is", async () => {
  const app = new App(), path = join(app.project, "shot.png"), named = typed(path, WINDOWS)!;
  // The path alone, as only then an agent takes it for the picture. The clipboard is given back after the last one.
  const asked = async () => { await app.until(() => app.clipboard === "mine"); return app.pasted.splice(0).map(([pane, text]) => { assert.equal(pane, "agent"); return text; }); };
  app.clipboard = "mine";
  app.make("shot.png", png(792, 396), 60); // half as large on the screen: 396 × 198
  await app.open();
  await app.until(() => app.about.includes("792×396"));
  const room = Number(app.find("preview-picture").calls.h![0]), top = (room - 198) / 2;
  await app.drag("preview-picture", [10, top + 10], [50, top + 30]);
  assert.ok(!app.has("part")); // nobody asked for that
  assert.equal(app.find("zoom").text, "50%"); // and it was no click
  await app.key("m");
  assert.match(app.preview.text, /Drag over a part/);
  await app.drag("preview-picture", [110, top + 60], [90, top + 40], [10, top + 10]); // also from the lower right
  assert.deepEqual(["left", "top", "w", "h"].map(side => app.find("part").calls[side]![0]), [10, top + 10, 100, 50]);
  assert.equal(app.find("hand").text, "Part to agent");
  await app.key("a");
  await app.key("a"); // too soon, and typed only once
  assert.deepEqual(await asked(), [named, "(shot.png: the part at x 20-220, y 20-120 of 792x396) "]);
  assert.ok(!app.has("part"));
  await app.key("a");
  assert.deepEqual(await asked(), [named, "(shot.png) "]); // that was for one time

  await app.click("mark");
  await app.key("space"); // in actual size: its middle is seen
  await app.drag("preview-picture", [0, room / 2], [100, room / 2 + 50]);
  await app.click("hand");
  assert.deepEqual(await asked(), [named, "(shot.png: the part at x 198-298, y 198-248 of 792x396) "]);
  await app.key("0", "m");
  await app.drag("preview-picture", [200, top + 100], [390, top + 150], [440, top + 700]); // let go out of the picture
  app.moveMouse({ position: { x: 20, y: 60 }, pressed_button: "left" }); // on the way to something else that is pressed
  mkdirSync(app.panes[0]!.cwd = join(app.project, "art")); // the same project, but the file isn't in there
  await app.key("a");
  assert.deepEqual(await asked(), [named, `(${path}: the part at x 400-792, y 200-396 of 792x396) `]);
  app.panes[0]!.cwd = app.project;

  await app.key("m", "space");
  await app.drag("preview-picture", [100, room / 2], [110, room / 2 + 10], // the start stays where it is on the picture
    () => app.find("preview-picture").on.on_scroll_wheel!({ delta: { x: -50, y: 0 }, modifiers: {} }, app.cx), [150, room / 2 + 20]);
  await app.key("a");
  app.clipboard = "copied meanwhile";
  await app.until(() => app.pasted.length === 2);
  await app.until(() => app.clipboard === "copied meanwhile"); // and not what was there before that
  app.clipboard = "mine";
  assert.deepEqual(await asked(), [named, "(shot.png: the part at x 298-398, y 198-218 of 792x396) "]);

  await app.key("0", "m");
  await app.drag("preview-picture", [10, top + 10], [50, top + 30]);
  await app.drag("preview-picture", [60, top + 60], [61, top + 60]); // a click takes it away
  assert.ok(!app.has("part"));
  assert.equal(app.find("zoom").text, "50%");
  await app.key("m");
  assert.doesNotMatch(app.preview.text, /Drag/);
});

test("while a part is marked no other file takes over, and it is gone when the picture is another", async () => {
  const app = new App(), marked = () => app.has("part"), mark = async () => { await app.key("m"); await app.drag("preview-picture", [100, 200], [200, 300]); assert.ok(marked()); };
  app.make("shot.png", png(400, 400), 60);
  await app.open();
  await app.until(() => app.has("mark"));
  await mark();
  app.make("new.png", png(300, 300), 30);
  await app.lists("new.png", ">shot.png");
  assert.ok(marked());
  await app.key("m");
  await app.lists(">new.png", "shot.png"); // Latest is still on
  await app.until(() => app.about.includes("300×300"));
  await mark();
  app.make("new.png", png(310, 310), 10); // what was there may be elsewhere now
  await app.until(() => app.about.includes("310×310"));
  assert.ok(!marked());
  await app.until(() => app.has("version-prev"));
  await mark();
  await app.click("version-prev");
  await app.until(() => app.about.includes("300×300"));
  assert.ok(!marked() && !app.has("mark")); // an agent can't find that one
  await app.click("version-next");
  await app.until(() => app.has("mark"));
  await mark();
  await app.key("s");
  assert.ok(!marked() && !app.has("mark"));
  await app.key("s", "down");
  await app.until(() => app.about.includes("400×400") && app.has("mark"));
  app.panes[0]!.terminal = null; // nobody to tell
  app.cx.notify();
  await app.until(() => !app.has("mark"));
});

test("what waited while a part was marked comes up, however that ends", async () => {
  const app = await remade(2), mark = async () => { await app.until(() => app.has("mark")); await app.key("m"); await app.drag("preview-picture", [100, 200], [200, 300]); assert.ok(app.has("part")); };
  await app.until(() => app.has("version-prev"));
  await mark();
  app.make("b.png", png(300, 50), 20);
  await app.lists("b.png", ">a.png", "other.png");
  await app.key("right"); // there is no newer version, so nothing ends
  assert.ok(app.has("part"));
  await app.lists("b.png", ">a.png", "other.png");
  await app.key("left"); // another version ends it
  await app.lists(">b.png", "a.png", "other.png");
  await app.until(() => app.about.includes("300×50"));

  await mark();
  app.make("c.png", png(310, 50), 15);
  await app.lists("c.png", ">b.png", "a.png", "other.png");
  app.make("b.png", png(301, 50), 17); // the picture itself is made again
  await app.lists(">c.png", "b.png", "a.png", "other.png");

  await mark();
  const box = join(app.home, "data/showcase/open"), given = write(join(app.dir, "elsewhere/given.png"), png(80, 40));
  write(join(box, "t1"), `${given.replaceAll("\\", "/")}\n`); // an agent shows one
  app.watched.get(box.replaceAll("\\", "/"))!.tell!([join(box, "t1")]);
  await app.lists("given.png", ">c.png", "b.png", "a.png", "other.png");
  assert.ok(app.has("part"));
  app.panes[0]!.terminal = null; // nobody to tell any more
  app.cx.notify();
  await app.until(() => !app.has("hand"));
  await app.click("mark");
  await app.lists(">given.png", "c.png", "b.png", "a.png", "other.png");
  await app.until(() => app.about.includes("80×40") && !app.has("mark"));
});

test("a file is opened, shown in its folder, or its path copied", async () => {
  const app = await pictures("one.png");
  await app.click("app");
  await app.click("copy");
  assert.equal(app.clipboard, join(app.project, "one.png"));
  await app.click("reveal");
  await app.until(() => app.did.join() === "open one.png,reveal one.png");
  app.screen.on.on_size_change!({ width: 380, height: 700 }, app.cx);
  await app.until(() => !app.has("copy") && app.has("app")); // there is no room for all of them
});
