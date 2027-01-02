// Pictures, sounds, videos, documents and packages in the focused terminal's project, newest first,
// with a preview and a sound player.
//
// image() only reads files inside Herdr's own folder and doesn't follow links, so what is shown is
// copied to data/showcase/cache first. Mods have no sound element: programs outside play them.
import { View, div, svg, image } from "gpui-kit";
import type { AsyncContext, Context, Element, FocusHandle, KeyEvent, MouseMoveEvent } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Slider, SliderIndicator, SliderState, SliderThumb, SliderTrack, TextView } from "gpui-base";
import { appHome, checking, closeOverlay, exec, focused, home, nextCommand, notify, panes, props, run, settings, spaces, theme, watchFolder, window } from "herdr";
import type { Item, Kind, Loaded, Look, Part, Seen, Shown, Version, Volume, Words } from "./common.ts";
import { FITTED, HTML, KINDS, MARKDOWN, SOURCE, SVG, WORDS, backslashes, baseName, bytes, captions, clamp, clock, copied, drawnAs, edges, errorText, files, findVersions, folded, isKept, kindOf, laid, missingFrom, moved, named, nextScale, opens, partner, pointIn, showVersion, since, skipped, slashes, stamp, tiled, typed, unfinished, versionShown, versionsOf, volumeAt, volumeFrom, volumeStep, volumeText, windowsMedia, within, zoomed } from "./common.ts";

type Color = `#${string}`;
type Colors = Record<string, Color>; // see theme()
type Place = { cwd: string; machine: string | null; pane: string | null };
type Box = { width: number; height: number };
type Point = { x: number; y: number };
type Status = "loading" | "ready" | "error" | "remote" | "wsl";
type Filter = "all" | Kind;
type Order = "shared" | "updated";
/** A file that was asked for, and the project that was shown then, if one was. */
type Asked = Item & { root: string | null; gone?: boolean };

const CACHE = "data/showcase/cache";
const OPEN = "data/showcase/open"; // see inboxLoop
const BARS = 72;
const HEADER = 40, DETAILS = 44, ORDER = 30, ROW = 48, PAGER = 32, CAPTION = 20, MOST_PICKS = 4;
const PLAYER_START = 250; // ms from asking for a player until it is heard

let words: Words = WORDS.en;
let volume = volumeFrom(""), known = false; // one for all sounds, in all tabs; known once it is read or set
let order: Order | null = null; // of the list, in all tabs; null until it is read or chosen
let fresh = true; // no copy of this version of the mod has started yet

const hash = (text: string) => { let h = 5381; for (const c of text) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0; return h.toString(36); };
const keyOf = (item: Item) => `${hash(item.path)}-${item.mtime}-${item.size}`;
// Plain text as a Markdown code block, with a fence longer than any in the text.
const fenced = (text: string) => {
  const fence = "`".repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map(run => run.length + 1)));
  return `${fence}\n${text}\n${fence}`;
};

/** A picture that is compared: a file as it is now, or an earlier version of it. `seen` is null if it can't be shown. */
/** The copy of an earlier version, as a file. */
const copyOf = (version: Version): Item => ({ path: `${own()}/${CACHE}/${version.file}`, mtime: version.mtime, size: version.size, kind: "image" });
/** A file in the list, or an earlier version of it with its number. */
type Row = { item: Item; version?: Version; n?: number };
type Pick = { path: string; item: Item; key: string; mtime: number; version?: Version; seen?: Seen | null; paper?: boolean };

const isAgent = (p: ReturnType<typeof panes>[number]) => p.status !== null || Boolean(p.program.agent);
/** SVG doesn't say how large it is: then it fills the box. */
const sizeOf = (seen: Seen, box: Box): Box => seen.w && seen.h ? { width: seen.w, height: seen.h } : box;

const ago = (mtime: number) => since(mtime, words);

const windows = () => /^[a-z]:[\\/]/i.test(appHome());
const own = () => windows() ? slashes(appHome()) : appHome();
const native = (path: string) => windows() ? backslashes(path) : path;

let onWindows: ReturnType<typeof windowsMedia> | null = null;
async function media(...given: (string | number)[]): Promise<string> {
  const args = given.map(String);
  if (windows() && settings().wsl) throw new Error(words.wsl); // exec() runs everything in there
  if (windows()) onWindows ??= windowsMedia(`${own()}/mods/showcase`, `${own()}/data/showcase/bin`, (program, args, timeout) => exec(program, args, { timeout }));
  const r = onWindows ? await onWindows(args) : await exec("sh", [`${own()}/mods/showcase/media.sh`, ...args], { timeout: 60000 });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "failed");
  return r.stdout;
}

const volumeFile = () => `${own()}/data/showcase/volume`, orderFile = () => `${own()}/data/showcase/order`;
let saving: Promise<void> | null = null, unsaved = false;
/** Players hear of it through the file, while they play. A slider moves faster than it is written: the last one counts. */
async function saveVolume() {
  unsaved = true;
  saving ??= (async () => { while (unsaved) { unsaved = false; await media("setting", volumeFile(), volumeText(volume)).catch(() => null); } })().finally(() => { saving = null; });
  await saving;
}

let ordering: Promise<unknown> = Promise.resolve();
/** One after the other, or a slow one could bring back what was chosen before. */
const saveOrder = () => { ordering = ordering.then(() => media("setting", orderFile(), order!)).catch(() => null); };

/** Says why something didn't work: a program that is missing, or else `what`. */
function complain(error: unknown, what: string) {
  const program = missingFrom(error);
  notify({ title: "Showcase", body: program ? words.needs(program) : what, level: "error" });
}

// The folder of the focused terminal. While the keyboard is in a pane without one (this mod, right
// after it opens), the terminal used last in this tab, else the tab's first.
function place(last: string | null | undefined): Place | null {
  const f = focused();
  const here = panes().filter(p => p.tab === f?.tab && p.terminal && p.cwd);
  const pane = here.find(p => p.pane === f?.pane) ?? here.find(p => p.pane === last) ?? here[0];
  const space = spaces().find(s => s.active);
  const cwd = (!f?.pane && f?.cwd) || pane?.cwd || space?.folder; // no pane: a layout's own terminal
  return cwd ? { cwd, machine: space?.machine ?? null, pane: pane?.pane ?? null } : null;
}

export default class Showcase extends View {
  // They get their values in init(). `declare` leaves nothing in the JavaScript.
  declare handle: FocusHandle;
  declare listScroll: ScrollHandle;
  declare items: Item[];
  declare extra: Asked[];
  declare ordered: Order | null; // the order that this view goes by already
  declare given: { path: string; at: number } | null;
  declare thumbs: Record<string, string | false>;
  declare filter: Filter;
  declare follow: boolean;
  declare from: string | null | undefined;
  declare selected: string | null;
  declare shown: Shown | null;
  declare look: Look;
  declare grab: { x: number; y: number; k: number; at: Point; from: Point; moved: boolean; over: boolean } | null;
  declare marking: { part: Part | null } | null;
  declare gifts: { to: ReturnType<typeof panes>[number]; path: string; about: string | null; part: boolean }[];
  declare picks: Pick[] | null;
  declare older: Record<string, Version[]>;
  declare wanted: string | null;
  declare lookups: number;
  declare framed: { size: Box; box: Box } | undefined; // the picture as it was drawn last
  declare stashed: Set<string>;
  declare sound: { pid: string | null; from: number; startedAt: number; playing: boolean; turn: number };
  declare seen: string; // the time and the playhead as they were drawn last
  declare held: number | null;
  declare before: number | null;
  declare late: boolean;
  declare seekBar: SliderState;
  declare volumeBar: SliderState;
  declare closed: string;
  declare status: Status;
  declare error: string;
  declare worded: boolean;
  // Which folder is shown, and the search for its files.
  declare where: Place | undefined;
  declare source: string | null | undefined; // the terminal that was used last
  declare root: string | null;
  declare mode: string;
  declare found: (() => void) | undefined; // the loop that watches waits for a folder
  declare watch: ReturnType<typeof watchFolder> | undefined;
  declare boxWatch: ReturnType<typeof watchFolder> | undefined;
  declare scanning: Promise<void> | null;
  declare scanAgain: boolean;
  declare restUntil: number;
  declare busy: boolean | undefined; // Git was writing in a worktree
  declare drawing: boolean;
  declare drawAgain: boolean;
  declare box: string | undefined; // see inboxLoop
  declare pane: string | undefined;
  declare size: Box | undefined;
  declare inText: boolean; // whether the keyboard is in the text of a preview
  declare pressed: "text" | null;

  init(_props: unknown, cx: AsyncContext) {
    const p = props() ?? {};
    this.handle = cx.focus_handle();
    this.listScroll = ScrollHandle.new();
    this.items = [];      // { path, mtime, size, kind }
    this.extra = [];      // what was asked for, the latest first: links, drops, commands, agents. See shared()
    this.ordered = order;
    this.given = null;    // what an agent asked to show: { path, at }, the latest until a newer file
    this.thumbs = {};     // key -> cached file, or false when it can't be drawn
    this.filter = "all";
    this.follow = !p.file; // show whatever was made last
    this.from = p.from;    // the terminal pane an agent opened this beside
    this.selected = null;
    this.shown = null;    // what the preview holds: { key, status, ... }
    this.look = FITTED;   // how large a picture is, and which part of it is seen
    this.grab = null;     // where the mouse has it
    this.marking = null;  // while a part of the picture is marked: which one, as soon as there is one
    this.gifts = [];      // files on their way into a terminal
    this.picks = null;    // the pictures that are ticked in the list, to compare them
    this.older = {};      // while comparing: path -> its earlier versions, oldest first
    this.lookups = 0;     // how often they were looked up
    this.wanted = null;   // the version that is shown as soon as its file is
    this.stashed = new Set(); // keys of the pictures that are copied, to compare with later
    this.sound = { pid: null, from: 0, startedAt: 0, playing: false, turn: 0 };
    this.seen = "";
    this.held = null;     // where the seek bar is while it is dragged, in seconds
    this.seekBar = SliderState.new({ min: 0, max: 1, step: 0.001 });
    this.seekBar.on("change", (part, cx) => { this.held = Number(part) * (this.shown?.duration ?? 0); cx.notify(); });
    this.seekBar.on("release", (part, cx) => { this.held = null; this.seek(Number(part) * (this.shown?.duration ?? 0), cx); this.letGo(cx); });
    this.volumeBar = SliderState.new({ min: 0, max: 100, step: 1, value: 100 });
    this.volumeBar.on("change", (to, cx) => { this.before ??= volume.level; this.setVolume(volumeAt(Number(to), this.before), cx); cx.notify(); });
    this.volumeBar.on("release", (_to, cx) => { this.before = null; this.letGo(cx); });
    this.before = null;   // the volume before it was dragged
    this.late = false;    // a new file waits until the bar is let go, or nothing is marked any more
    this.closed = `${own()}/${CACHE}/${hash(`${Date.now()} ${Math.random()}`)}.closed`; // see close()
    this.status = "loading";
    this.worded = checking(); // nothing is drawn before the language is known
    if (checking()) return;
    const reloaded = fresh;
    fresh = false;
    cx.spawn(async cx => {
      words = (await media("language").catch(() => "en")).trim() === "ja" ? WORDS.ja : WORDS.en;
      const read = (file: string) => media("setting", file).catch(() => null);
      const [kept, sorted] = await Promise.all([known ? null : read(volumeFile()), order ? null : read(orderFile())]);
      if (kept !== null && !known) { volume = volumeFrom(kept); known = true; }
      order ??= sorted?.trim() === "shared" ? "shared" : "updated";
      this.worded = true;
      cx.notify();
    });
    cx.spawn(async cx => {
      if (reloaded) await media("hush").catch(() => null); // a reload doesn't call close()
      await media("sweep", `${own()}/${CACHE}`, `${own()}/${OPEN}`).catch(() => null);
      this.inboxLoop(cx, Boolean(p.overlay));
    });
    cx.spawn(async cx => {
      for (;;) { this.command(await nextCommand(), cx); cx.notify(); }
    });
    if (p.file) cx.spawn(async cx => { await this.open(p.file, cx); });
    if (p.overlay) this.handle.focus();
    this.watchLoop(cx);
    // For the clock and the playhead, and for the order of the list. Else it does nothing.
    cx.timer.every(250, cx => this.tick(cx));
    // On Linux Herdr doesn't watch folders that Git ignores, and that is where builds go. Nor does anything tell when Git is done.
    cx.timer.every(5000, cx => {
      const w = window();
      if (w?.visible && (w.platform === "linux" || this.busy) && this.root && this.mode !== "shallow" && !this.scanning && Date.now() > this.restUntil) cx.spawn(async cx => { await this.scan(cx).catch(() => null); });
    });
  }

  async close() {
    this.watch?.cancel();
    this.boxWatch?.cancel();
    // The marker also stops a player that was asked for but hasn't said its pid yet.
    if (this.sound.turn) await media("stop", this.sound.pid ?? 0, this.closed).catch(() => null);
  }

  // ---- finding files

  moveTo(where: Place, cx: Context) {
    this.where = where;
    if (where.machine) { this.leave("remote", cx); return; }
    if (windows() && settings().wsl) { this.leave("wsl", cx); return; }
    cx.spawn(async cx => {
      let moved = false;
      try {
        const [root, mode] = (await media("root", where.cwd)).split("\n");
        if (this.where !== where || root === this.root) return; // another folder of the same project
        this.leave("loading", cx);
        this.root = root!;
        for (const e of this.extra) e.root ??= root!;
        this.mode = mode!;
        moved = true;
        this.found?.(); // it is watched from here on: a file made during the scan counts too
        await this.scan(cx);
      } catch (error) {
        if (this.where !== where) return;
        this.leave("error", cx, moved ? this.root : null);
        this.error = errorText(error);
        cx.notify();
      }
    });
  }

  /** The list goes away, and with it what stops a sound. */
  leave(status: Status, cx: Context, root: string | null = null) {
    this.root = root;
    this.items = [];
    this.endAll();
    this.status = status;
    this.watch?.cancel();
    this.held = this.before = null; // a bar that is no longer drawn isn't let go
    if (!this.current()) this.stop(cx);
  }

  // One at a time, or an older result could come in last. What changes meanwhile is looked at right after it.
  async scan(cx: Context) {
    if (this.scanning) { this.scanAgain = true; return this.scanning; }
    const start = Date.now();
    this.scanning = (async () => { do {
      this.scanAgain = false;
      try { await this.scanOnce(cx); } catch (error) { if (!this.scanAgain) throw error; } // it may be of the folder before
    } while (this.scanAgain); })();
    try { await this.scanning; } finally {
      this.scanning = null;
      this.restUntil = Date.now() + 3 * (Date.now() - start); // a big project isn't searched all the time
    }
  }

  async scanOnce(cx: Context) {
    const root = this.root;
    if (!root) return;
    const out = await media("scan", root, this.mode, `${own()}/data`, ...KINDS.map(k => k.types.replaceAll(" ", ",")));
    await this.recheck();
    if (this.root !== root) return;
    const first = !this.items.length;
    this.items = files(out);
    this.busy = unfinished(out);
    this.status = "ready";
    this.settle(cx);
    if (first) this.reveal();
    this.drawThumbs(cx);
    this.stash(cx);
    cx.notify();
  }

  // Files from outside the list aren't watched: see which still exist, and as what.
  async recheck() {
    const before = this.extra, asked = [...before, ...this.picks ?? []].map(e => e.path);
    if (!asked.length) return;
    const out = await media("facts", ...asked).catch(() => null);
    if (out === null) return;
    const found = new Map(files(out).map(f => [f.path, f]));
    // What came in meanwhile stays as it is. What is gone is only hidden, as a build may make it again.
    this.extra = this.extra.map(e => { const f = found.get(e.path); return !before.includes(e) ? e : f ? { ...e, mtime: f.mtime, size: f.size, gone: false } : { ...e, gone: true }; });
    if (!this.picks?.length) return;
    const picks = this.picks.filter(p => p.version || found.has(p.path) || !asked.includes(p.path));
    for (const pick of picks) { const f = found.get(pick.path); if (f) pick.item = { ...pick.item, mtime: f.mtime, size: f.size }; }
    this.setPicks(picks.length ? picks : null);
  }

  // Shows what should be shown now. Never takes a sound away while it plays.
  settle(cx: Context) {
    this.refreshPicks(cx);
    const now = this.current(), top = this.latest();
    if (!now && !top) this.stop(cx); // its file is gone, and there is nothing else
    if (!now || this.shown?.key !== keyOf(now)) this.marking = null; // what was there may be elsewhere now
    this.late = !this.sound.playing && (this.held !== null || this.before !== null || this.marking !== null); // what the pointer is on stays there
    if (top && (!now || (!this.sound.playing && !this.late && (!this.passes(now) || (this.follow && now.path !== top.path))))) { this.select(top, cx, false); this.reveal(); }
    else if (now && this.shown?.key !== keyOf(now)) { // rewritten on disk
      const old = this.picks && (this.wanted ?? versionShown(this.shown)?.file); // stays chosen in the list
      this.show(now, cx);
      this.wanted = old || null;
    }
  }

  watchLoop(cx: Context) {
    cx.spawn(async cx => {
      let due = false;
      for (;;) {
        if (!this.root) { await new Promise<void>(go => { this.found = go; }); continue; }
        if (this.mode === "shallow") { // a home folder or disk is too big to watch
          await cx.sleep(windows() ? 15000 : 5000); // there every program that starts holds up typing for a moment
          if (window()?.visible) await this.scan(cx).catch(() => null);
          continue;
        }
        const root = this.root, cache = `${own()}/data/`;
        try {
          const watch = this.watch = watchFolder(root); // before the scan, so nothing falls between
          if (due) {
            await cx.sleep(300); // let the file finish
            if (this.root === root) await this.scan(cx);
            if (this.root !== root) continue; // moved on: look there once it is watched
          }
          const paths = windows() ? (await watch).map(slashes) : await watch;
          due = this.root === root && await this.matters(root, paths.filter(p => !p.startsWith(cache)));
        } catch {
          await cx.sleep(5000);
          await this.scan(cx).catch(() => null);
        }
      }
    });
  }

  // Of a folder that is moved in or out only its own path is reported, not the files in it.
  async matters(root: string, paths: string[]) {
    if (this.extra.some(e => paths.some(p => e.path === p || e.path.startsWith(`${p}/`)))) return true; // asked for, wherever it is
    paths = paths.filter(p => !skipped(root, p));
    if (paths.some(p => p === root || kindOf(p))) return true;
    let rest = paths.filter(p => !kindOf(p));
    if (rest.some(p => this.items.some(i => i.path.startsWith(`${p}/`)))) return true;
    if (windows()) { // a look at them takes as long as a scan
      if (rest.some(p => !baseName(p).includes("."))) return true;
      rest = rest.filter(p => !SOURCE.test(p));
    }
    return rest.length > 0 && media("folder", ...rest.slice(0, 100)).then(() => true, () => false);
  }

  // The other end of show.sh, for agents: it writes the files to show to data/showcase/open/<tab>.
  // <tab>.pane next to it says which pane shows them, so show.sh doesn't open another.
  inboxLoop(cx: Context, overlay: boolean) {
    cx.spawn(async cx => {
      let last: string | null = null;
      for (;;) {
        if (!this.box) { await cx.sleep(300); continue; }
        const { box, pane } = this;
        try {
          const watch = this.boxWatch = watchFolder(`${own()}/${OPEN}`);
          const [at, ...paths] = (await media("inbox", box, pane ?? "")).split("\n").filter(Boolean);
          const note = [box, at, ...paths].join("\n");
          // A dialog was opened for something else: only what comes in after that is for it.
          if (paths.length && note !== last && !(overlay && last === null)) await this.give(paths, Number(at), cx);
          last = note;
          if (this.box === box && this.pane === pane) await Promise.race([watch, cx.sleep(30000)]);
          watch.cancel();
        } catch { await cx.sleep(3000); }
      }
    });
  }

  ask(found: Item[]) {
    const all: Asked[] = [...found.map(item => ({ ...item, root: this.root })), ...this.extra.filter(e => !found.some(f => f.path === e.path))];
    let here = 0, gone = 0; // those that are gone don't push out the others
    this.extra = all.filter(e => e.gone ? gone++ < 20 : here++ < 20);
  }

  async give(paths: string[], at: number, cx: Context) {
    const found = files(await media("facts", ...new Set(paths))); // in the same order, without those that don't exist
    if (!found.length) return;
    this.ask(found);
    this.given = { path: found[0]!.path, at };
    this.follow = true;
    this.setPicks(null);
    this.filter = "all";
    this.settle(cx);
    this.reveal();
    this.drawThumbs(cx);
    cx.notify();
  }

  /** Keeps a copy of each picture, to compare it with once it has changed. */
  stash(cx: Context) {
    const todo = this.all().filter(i => i.kind === "image" && isKept(i.path) && !this.stashed.has(keyOf(i)));
    if (!todo.length && !this.picks) return;
    for (const item of todo) this.stashed.add(keyOf(item));
    cx.spawn(async cx => { for (let i = 0; i < todo.length; i += 10) await media("stash", `${own()}/${CACHE}`, ...todo.slice(i, i + 10).flatMap(item => [item.path, keyOf(item)])).catch(() => null); await this.findOlder(cx); });
  }
  /** The earlier versions, for the list while comparing. */
  async findOlder(cx: Context) {
    const turn = ++this.lookups, older = this.picks && await versionsOf(media, `${own()}/${CACHE}`, this.visible(), keyOf).catch(() => null);
    if (!older || !this.picks || turn !== this.lookups) return;
    for (const { path, version } of this.picks) { // what is ticked stays in the list
      const all = older[path] ?? [];
      if (version && !all.some(v => v.file === version.file)) older[path] = [version, ...all].sort((a, b) => a.mtime - b.mtime);
    }
    this.older = older;
    this.drawThumbs(cx);
    cx.notify();
  }

  drawThumbs(cx: Context) {
    if (this.drawing) { this.drawAgain = true; return; }
    this.drawing = true;
    cx.spawn(async cx => {
      try {
        do {
          this.drawAgain = false;
          // Pictures first: the others take longer. One that takes too long doesn't hold up the rest.
          const limit = window()?.platform === "macos" ? 8 : 20; // LibreOffice is slow to start
          const todo = this.all().sort((a, b) => Number(a.kind !== "image") - Number(b.kind !== "image"))
            .filter(i => i.kind !== "sound" && i.kind !== "other" && !(i.kind === "doc" && drawnAs(i.path) === "text"));
          const older = Object.values(this.older).flat().map(copyOf), stop = () => this.drawAgain || !this.picks; // these can wait
          if (windows()) await this.drawTogether(todo, cx);
          if (windows() && !stop()) await this.drawTogether(older, cx);
          for (const [i, item] of [...todo, ...older].entries()) {
            if (i >= todo.length && stop()) break;
            const key = keyOf(item);
            if (this.thumbs[key] !== undefined) continue;
            const file = `${CACHE}/${key}.thumb.png`;
            this.thumbs[key] = await media(item.kind === "image" ? "thumb" : "look", item.path, `${own()}/${file}`, 160, limit).then(() => file, () => false as const);
            cx.notify();
          }
        } while (this.drawAgain);
      } finally { this.drawing = false; }
    });
  }

  // Windows is slow to start programs, so there one draws several pictures. It can't draw SVG, but Herdr can.
  async drawTogether(todo: Item[], cx: Context) {
    const pictures = todo.filter(i => i.kind === "image" && this.thumbs[keyOf(i)] === undefined);
    for (const item of pictures.filter(i => SVG.test(i.path))) {
      const file = `${CACHE}/${keyOf(item)}.thumb`;
      this.thumbs[keyOf(item)] = await media("full", item.path, `${own()}/${file}`).then(() => `${file}.svg`, () => false as const);
      cx.notify();
    }
    for (const rest = pictures.filter(i => !SVG.test(i.path)); rest.length;) {
      const some = rest.splice(0, 10), file = (i: Item) => `${CACHE}/${keyOf(i)}.thumb.png`;
      const drawn = await media("thumbs", 160, ...some.flatMap(i => [i.path, `${own()}/${file(i)}`])).then(out => out.split("\n"), () => null);
      if (!drawn) continue; // one of them takes too long: they are drawn one by one after this
      some.forEach((item, n) => { this.thumbs[keyOf(item)] = drawn[n] === "1" && file(item); });
      cx.notify();
    }
  }

  // Opens one file from anywhere: a clicked link, a drop, `herdr-app do showcase.open:<path>`.
  async open(path: string, cx: Context) {
    if (path.startsWith("~/") || (windows() && path.startsWith("~\\"))) path = `${home()}${path.slice(1)}`;
    const [found] = files(await media("locate", path).catch(() => ""));
    if (!found) { notify({ title: "Showcase", body: words.missing(path), level: "error" }); return; }
    this.ask([found]);
    this.filter = "all";
    this.setPicks(null);
    this.select(found, cx);
    this.reveal();
    this.drawThumbs(cx);
    cx.notify();
  }

  // ---- choosing

  /** What was asked for while this project was shown, or is in it. The rest is there again when its project is. */
  shared() { return this.extra.filter(e => !e.gone && (e.root === this.root || (this.root !== null && e.path.startsWith(`${this.root}/`)))); }
  /** Every file once, the newest first. Or first what was asked for, the latest at the top, and then the others. */
  all() {
    const found = new Set(this.items.map(i => i.path)), ticked = this.picks?.map(p => p.item).filter(i => !found.has(i.path)) ?? [];
    const all = [...new Map([...this.shared(), ...ticked, ...this.items].map(i => [i.path, i])).values()]; // in the place of the first, as the last has it
    return order === "shared" ? all : all.sort((a, b) => b.mtime - a.mtime);
  }
  setOrder(to: Order, cx: Context) {
    order = to;
    saveOrder();
    this.reorder(cx);
  }
  /** Each order has a latest file of its own. */
  reorder(cx: Context) {
    this.ordered = order;
    this.settle(cx);
    this.reveal();
    cx.notify();
  }
  passes(item: Item) { return this.picks ? this.tickable(item) : this.filter === "all" || item.kind === this.filter; }
  visible() { return this.all().filter(i => this.passes(i)); }
  /** The rows of the list. While comparing, the earlier versions of a file are below it, the newest first. */
  rows(): Row[] {
    return this.visible().flatMap((item): Row[] => [{ item }, ...(this.picks && this.older[item.path] || []).map((version, i) => ({ item, version, n: i + 1 })).reverse()]);
  }
  chosen({ item, version }: Row) {
    if (item.path !== this.selected || !this.picks) return item.path === this.selected;
    const file = this.wanted ?? versionShown(this.shown)?.file;
    return version ? version.file === file : !this.older[item.path]?.some(v => v.file === file);
  }
  choose({ item, version }: Row, cx: Context) {
    this.select(item, cx);
    if (!this.picks) return;
    if (version) { this.wanted = version.file; this.turnToWanted(cx); } else this.toVersion(Infinity, cx);
  }
  reveal() { const at = this.rows().findIndex(r => this.chosen(r)); if (at >= 0) this.listScroll.scroll_to_item(at); }
  /** The file to follow: the first in the list, so the one that was shared last, or the newest. What an agent asks for is shown in any case, until there is a newer one. */
  latest() {
    const list = this.visible(), top = list[0] ?? null, { given } = this;
    if (order === "shared" || !given || (top && top.mtime > given.at)) return top;
    return list.find(i => i.path === given.path) ?? top;
  }
  current() { return this.all().find(i => i.path === this.selected) ?? null; }

  select(item: Item, cx: Context, byHand = true) {
    if (byHand) this.follow = false;
    if (this.selected !== item.path && !this.comparing()) this.look = FITTED;
    if (this.inText && this.selected !== item.path) { // the text goes away, and the keyboard with it
      this.inText = false;
      if (props()?.overlay || focused()?.pane === this.pane) this.handle.focus();
    }
    this.selected = item.path;
    this.wanted = null;
    this.show(item, cx);
  }

  step(by: number, cx: Context) {
    const list = this.rows();
    if (!list.length) return;
    const at = list.findIndex(r => this.chosen(r));
    const next = clamp(at < 0 ? 0 : at + by, 0, list.length - 1);
    this.choose(list[next]!, cx);
    this.listScroll.scroll_to_item(next);
  }

  show(item: Item, cx: Context) {
    const key = keyOf(item);
    if (this.shown?.key === key) return;
    this.stop(cx);
    this.sound.from = 0;
    this.held = this.before = this.marking = null;
    const shown: Shown = this.shown = { key, status: "loading" };
    cx.spawn(async cx => {
      try {
        Object.assign(shown, await this.load(item, key), { status: "ready" });
      } catch (error) { Object.assign(shown, { status: "error", needs: missingFrom(error) }); }
      cx.notify();
      await findVersions(media, `${own()}/${CACHE}`, item, shown).catch(() => null);
      if (this.shown !== shown) return;
      this.turnToWanted(cx);
      cx.notify();
    });
  }

  toVersion(n: number, cx: Context) {
    const shown = this.shown;
    if (!shown?.before) return;
    this.wanted = null;
    n = clamp(n, 0, shown.before.length);
    if (n === shown.at) return;
    if (this.marking) this.markPart(cx); // ends it
    if (this.shown !== shown) return; // a file had waited for that
    const path = this.selected!, all = shown.before.length;
    cx.spawn(async cx => {
      await showVersion(shown, n, (file, name) => this.copyToShow(`${own()}/${CACHE}/${file}`, name));
      if (shown.before!.length < all && this.older[path]) this.older[path] = [...shown.before!]; // one couldn't be shown
      cx.notify();
    });
  }
  turnVersion(by: number, cx: Context) { this.toVersion((this.shown?.at ?? 0) + by, cx); if (this.picks) this.reveal(); }
  turnToWanted(cx: Context) {
    const { shown, wanted } = this, all = this.older[this.selected ?? ""] ?? [], at = (list: Version[] = []) => list.findIndex(v => v.file === wanted);
    if (!shown || !wanted || shown.status === "loading") return;
    if (at(shown.before) < 0 && at(all) >= 0) Object.assign(shown, { before: [...all], at: all.length, now: shown.now ?? { file: shown.file, w: shown.w, h: shown.h } });
    if (at(shown.before) >= 0) this.toVersion(at(shown.before), cx); else this.wanted = null;
  }
  /** "Version 2", as the row below the picture counts them. */
  versionName(path: string, version: Version) {
    const all = this.older[path] ?? (path === this.selected ? this.shown?.before : null), n = (all?.findIndex(v => v.file === version.file) ?? -1) + 1;
    return n ? `${words.version} ${n}` : words.version;
  }

  // ---- comparing

  tickable(item: Item) { return item.kind === "image" || Boolean(this.picks?.some(p => p.path === item.path)); }
  comparing() { return (this.picks?.length ?? 0) > 1; }
  setPicks(picks: Pick[] | null) {
    const was = this.comparing();
    this.picks = picks;
    if (!picks) this.older = {};
    if (was !== this.comparing()) this.look = FITTED; // its scale was that of other pictures
  }
  /** Neither compares nor marks any more. */
  endAll() { this.setPicks(null); this.marking = null; }
  canCompare(item: Item) { return this.picks !== null || versionShown(this.shown) !== null || (item.kind === "image" && this.all().filter(i => i.kind === "image").length > 1); }
  /** Starts with what is shown. If that is an earlier version, the file as it is now goes next to it. */
  compare(cx: Context) {
    const item = this.current(), version = versionShown(this.shown);
    if (this.picks || !item || !this.canCompare(item)) { this.setPicks(null); this.reveal(); return; }
    this.follow = false;
    this.endAll();
    this.setPicks([]);
    if (version) this.pick(item, cx, version);
    this.pick(item, cx);
    this.reveal();
    cx.spawn(async cx => { await this.findOlder(cx); this.reveal(); });
  }
  pick(item: Item, cx: Context, version?: Version) {
    const pick: Pick = { path: item.path, item, key: version?.file ?? keyOf(item), mtime: (version ?? item).mtime, version };
    this.setPicks([...this.picks ?? [], pick].sort((a, b) => a.mtime - b.mtime));
    this.fill(pick, item, cx);
  }
  mark(item: Item, cx: Context, version?: Version) {
    if (!this.picks || !this.tickable(item)) return;
    const has = this.picks.find(p => p.path === item.path && p.version?.file === version?.file);
    if (has) this.setPicks(this.picks.filter(p => p !== has));
    else if (this.picks.length < MOST_PICKS) this.pick(item, cx, version);
  }
  fill(pick: Pick, item: Item, cx: Context) {
    const { key, version } = pick;
    cx.spawn(async cx => {
      const seen = await (version ? this.copyToShow(`${own()}/${CACHE}/${version.file}`, `${version.file.replace(/\.\w+$/, "")}.v`) : this.load(item, key)).catch(() => null);
      if (pick.key !== key) return; // made again meanwhile
      pick.seen = seen?.file ? { file: seen.file, w: seen.w, h: seen.h } : null;
      pick.paper = item.kind !== "image";
      cx.notify();
    });
  }
  /** After a look at the folder: a file that was made again is loaded again. */
  refreshPicks(cx: Context) {
    for (const pick of this.picks ?? []) {
      const { item } = pick;
      if (pick.version || pick.key === keyOf(item)) continue;
      Object.assign(pick, { key: keyOf(item), mtime: item.mtime });
      this.fill(pick, item, cx);
    }
    this.picks?.sort((a, b) => a.mtime - b.mtime);
  }

  async copyToShow(path: string, name: string): Promise<Seen> {
    const [, file, w, h] = (await media("full", path, `${own()}/${CACHE}/${name}`)).trim().match(/^(.*) (\d+) (\d+)$/)!;
    return { file: `${CACHE}/${file}`, w: Number(w), h: Number(h) };
  }

  async load(item: Item, key: string): Promise<Loaded> {
    const out = `${CACHE}/${key}`;
    if (item.kind === "image") return this.copyToShow(item.path, key);
    if (item.kind === "sound") {
      // macOS decodes Ogg but its player won't play it, so that plays from a WAV copy.
      const copy = copied(item.path, windows()) ? `${own()}/${out}.wav` : null;
      const [seconds, peaks = ""] = (await media("wave", item.path, BARS, copy ?? "")).split("\n");
      return { play: copy ?? item.path, duration: Number(seconds), peaks: peaks.trim().split(" ").filter(Boolean).map(Number) };
    }
    const look = async (limit = 30) => {
      const [w, h, seconds, ownW, ownH] = (await media("look", item.path, `${own()}/${out}.png`, 1600, limit)).trim().split(" ").map(Number);
      return { file: `${out}.png`, w, h, duration: seconds, own: ownW && ownH ? [ownW, ownH] : null };
    };
    if (item.kind === "video") return look();
    if (item.kind === "other" && kindOf(item.path)) return {}; // see card()
    const how = drawnAs(item.path);
    if (how === "pages") return this.loadPage(item, key, 1);
    if (how === "look") try {
      return { ...await look(), paper: true, firstOnly: !HTML.test(item.path) };
    } catch (error) { if (!HTML.test(item.path)) throw error; } // nothing on Linux and Windows draws a page: its text, then
    try {
      const text = await media("text", item.path);
      const at = text.indexOf("\n"), body = text.slice(at + 1).trimEnd();
      return { text: MARKDOWN.test(item.path) ? body : fenced(body), cut: text.slice(0, at) === "cut" };
    } catch (error) {
      if (item.kind !== "other") throw error;
      return look(3).catch(() => ({}));
    }
  }

  async loadPage(item: Item, key: string, n: number): Promise<Loaded> {
    const file = `${CACHE}/${key}.p${n}.png`;
    const [w, h, page, pages] = (await media("page", item.path, `${own()}/${file}`, n)).trim().split(" ").map(Number);
    return { file, w, h, page, pages, paper: true };
  }

  turnPage(by: number, cx: Context) {
    const shown = this.shown, item = this.current(), now = shown?.want ?? shown?.page;
    if (!shown || !item || !now) return;
    const n = clamp(now + by, 1, shown.pages ?? 1);
    if (n === now) return;
    shown.want = n;
    cx.spawn(async cx => {
      const next = await this.loadPage(item, shown.key, n).catch(() => null);
      if (shown.want !== n) return; // turned again meanwhile
      if (next) Object.assign(shown, next);
      cx.notify();
    });
  }

  // ---- sound

  position() {
    const s = this.sound, end = this.shown?.duration ?? 0;
    return clamp(s.playing ? s.from + Math.max(0, Date.now() - s.startedAt) / 1000 : s.from, 0, end);
  }

  play(cx: Context, from = this.position()) {
    const item = this.current(), file = this.shown?.play, duration = this.shown?.duration ?? 0;
    if (item?.kind !== "sound" || this.shown?.status !== "ready" || !file) return;
    this.stop(cx);
    const s = this.sound, turn = ++s.turn;
    if (from >= duration - 0.05) from = 0;
    Object.assign(s, { from, playing: true, startedAt: Date.now() + PLAYER_START });
    cx.spawn(async cx => {
      try {
        const pid = (await media("play", file, from, this.closed, volumeFile())).trim();
        if (s.turn !== turn) { await media("stop", pid); return; } // stopped or moved meanwhile
        s.pid = pid;
      } catch (error) {
        if (s.turn === turn) s.playing = false;
        complain(error, words.cantPlay);
        cx.notify();
      }
    });
  }

  stop(cx: Context) {
    const s = this.sound, pid = s.pid;
    s.from = this.position();
    s.playing = false;
    s.pid = null;
    s.turn++;
    if (pid) cx.spawn(async () => { await media("stop", pid).catch(() => null); });
  }

  toggle(cx: Context) { if (this.sound.playing) this.stop(cx); else this.play(cx); }

  seek(to: number, cx: Context) {
    to = clamp(to, 0, this.shown?.duration ?? 0);
    const ended = to >= (this.shown?.duration ?? 0) - 0.05; // play() would start over
    if (this.sound.playing && !ended) { this.play(cx, to); return; }
    if (this.sound.playing) this.stop(cx);
    this.sound.from = to;
  }

  /** After a bar was let go, or a part was marked: shows what came up meanwhile. */
  letGo(cx: Context) {
    if (this.late) this.settle(cx);
    cx.notify();
  }

  setVolume(to: Volume, cx: Context) {
    volume = to;
    known = true;
    cx.spawn(async () => { await saveVolume(); }, { owner: null }); // also if this pane is closed meanwhile
  }

  tick(cx: Context) {
    if (this.ordered !== order) this.reorder(cx); // it was read, or chosen in another tab
    if (!this.sound.playing) return;
    const seen = `${clock(this.position())} ${Math.round(this.position() / (this.shown?.duration || 1) * 200)}`;
    if (this.held === null && this.position() >= (this.shown?.duration ?? 0)) { // while it is dragged, that decides how it goes on
      Object.assign(this.sound, { playing: false, pid: null, from: 0 });
      this.settle(cx);
      cx.notify();
    } else if (window()?.visible && seen !== this.seen) { this.seen = seen; cx.notify(); } // in a long sound little moves
  }

  // ---- input

  command(c: string, cx: Context) {
    if (c === "focus") this.handle.focus();
    else if (c === "wake") return; // show.sh asks whether a copy is on screen
    else if (c === "next") this.step(1, cx);
    else if (c === "prev") this.step(-1, cx);
    else if (c === "play") this.toggle(cx);
    else if (c.startsWith("open:")) cx.spawn(async cx => { await this.open(c.slice(5), cx); });
  }

  key(e: KeyEvent, cx: Context) {
    const item = this.current(), sound = item?.kind === "sound", pages = (this.shown?.pages ?? 0) > 1, comparing = this.comparing(), old = Boolean(this.shown?.before?.length), picture = comparing || this.hasPicture(item);
    const { control, alt, platform }: Partial<KeyEvent["modifiers"]> = e.modifiers ?? {}, plain = !control && !alt && !platform, typed = e.key_char ?? e.keystroke; // + is elsewhere on every keyboard
    if (e.keystroke === "down" || e.keystroke === "j") this.step(1, cx);
    else if (e.keystroke === "up" || e.keystroke === "k") this.step(-1, cx);
    else if (e.keystroke === "space") { if (sound) this.toggle(cx); else if (item?.kind === "video") this.external("open", item.path, cx); else if (picture) this.zoom("toggle"); }
    else if (sound && e.keystroke === "left") this.seek(this.position() - 5, cx);
    else if (sound && e.keystroke === "right") this.seek(this.position() + 5, cx);
    else if (sound && e.keystroke === "m") this.setVolume({ ...volume, muted: !volume.muted }, cx);
    else if (sound && plain && (typed === "+" || typed === "=")) this.setVolume(volumeStep(volume, 10), cx);
    else if (sound && plain && typed === "-") this.setVolume(volumeStep(volume, -10), cx);
    else if (picture && plain && (typed === "+" || typed === "=")) this.zoom(1);
    else if (picture && plain && typed === "-") this.zoom(-1);
    else if (picture && plain && typed === "0") this.look = FITTED;
    else if (item && plain && e.keystroke === "s" && this.canCompare(item)) this.compare(cx);
    else if (item && plain && e.keystroke === "x" && this.picks) this.mark(item, cx, this.rows().find(r => this.chosen(r))?.version);
    else if (old && e.keystroke === "left") this.turnVersion(-1, cx);
    else if (old && e.keystroke === "right") this.turnVersion(1, cx);
    else if (item && plain && e.keystroke === "m" && this.canMark(item)) this.markPart(cx);
    else if (item && plain && e.keystroke === "a") this.handOver(item, cx);
    else if (pages && !comparing && e.keystroke === "left") this.turnPage(-1, cx);
    else if (pages && !comparing && e.keystroke === "right") this.turnPage(1, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** "open" or "reveal", with the system's own apps. */
  external(what: "open" | "reveal", path: string, cx: Context) {
    cx.spawn(async () => {
      await media(what, path).catch(error => complain(error, words.cantOpen));
    });
  }

  /** The terminal of this tab that gets a file. */
  partner() {
    const tab = focused()?.tab, here = panes().filter(p => p.tab === tab && p.terminal);
    return partner(here, here.find(p => p.pane === this.source), isAgent);
  }

  // Of the file as it is now: an agent can't find an earlier version at its path. And not of an SVG file, whose size isn't known.
  canMark(item: Item) { return this.marking !== null || item.kind === "image" && Boolean(this.shown?.w) && !this.picks && !versionShown(this.shown) && this.hasPicture(item) && Boolean(this.partner()); }
  /** The next drag over the picture says which part is meant. A second time nothing is marked again. */
  markPart(cx: Context) {
    this.marking = this.marking ? null : { part: null };
    this.letGo(cx);
  }

  /** Puts the file there, as if it was dropped, and which part of it is marked. The rest is left to the person: nothing is sent. */
  handOver(item: Item, cx: Context) {
    const to = this.partner(), path = typed(native(item.path), windows()), overlay = props()?.overlay;
    const part = this.marking?.part, { own, w = 0, h = 0 } = this.shown ?? {}, size = own ?? [w, h];
    if (!to || this.gifts.some(gift => gift.path === path)) return; // pressed twice
    if (!path || to.status === "blocked") { // what is typed now could answer its question
      notify({ title: "Showcase", body: path ? words.asking : words.cantHand, level: "warning" });
      return;
    }
    const folder = slashes(to.cwd ?? ""), about = part ? `${words.part(within(folder, item.path), edges(part, size), size)} ` : isAgent(to) ? named(item.path, folder) : null;
    this.gifts.push({ to, path, about: about && native(about), part: Boolean(part) });
    if (this.marking) this.markPart(cx);
    if (this.gifts.length === 1) cx.spawn(async cx => {
      try { await this.pasteAll(cx); } finally { this.gifts.length = 0; }
      if (overlay) closeOverlay(overlay); // last, as what a dialog was doing ends with it
    }, { owner: null });
  }
  /** Only the clipboard's content can be pasted, so one goes after the other. A text that was in it comes back. */
  async pasteAll(cx: AsyncContext) {
    let before = cx.read_from_clipboard(), last = "";
    const paste = (text: string, pane: string) => {
      cx.write_to_clipboard(last = text);
      run("pane.focus", { pane });
      run("terminal.paste");
    };
    for (let gift; (gift = this.gifts[0]); this.gifts.shift()) {
      const { to, path, about, part } = gift;
      try {
        paste(path, to.pane);
        if (about) { // on its own, or the path wouldn't be taken for the picture
          await cx.sleep(200);
          // Much can have happened: a question that this could answer, a picture in the clipboard, or the person went on elsewhere.
          const now = panes().find(p => p.pane === to.pane), text = cx.read_from_clipboard(), there = focused()?.pane;
          if (now?.terminal === to.terminal && now.status !== "blocked" && text !== undefined && there) {
            if (text !== last) before = text;
            paste(about, to.pane);
            if (there !== to.pane) run("pane.focus", { pane: there });
          } else if (part) notify({ title: "Showcase", body: words.cantHand, level: "warning" });
        }
      } catch { notify({ title: "Showcase", body: words.cantHand, level: "warning" }); }
      await cx.sleep(400);
    }
    if (before !== undefined && cx.read_from_clipboard() === last) cx.write_to_clipboard(before);
  }

  // ---- drawing

  button(id: string, label: string, t: Colors, onClick: (cx: Context) => void, on = false, pad = 8) {
    return div().id(id).h(24).px(pad).flex().flex_none().items_center().rounded(6).text_size(12).cursor_pointer()
      .text_color(on ? t.foreground : t.muted).when(on, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .on_click((_e, cx) => { onClick(cx); cx.notify(); }).child(label);
  }

  /** One that does something with the file. Those that only turn or zoom have no border. */
  bordered(id: string, label: string, t: Colors, onClick: (cx: Context) => void, on = false, pad = 8) {
    return this.button(id, label, t, onClick, on, pad).border(1).border_color(t.border);
  }

  /** The one that is meant to be seen first. */
  mainButton(id: string, label: string, t: Colors, onClick: (cx: Context) => void) {
    return this.button(id, label, t, onClick, false, 10).bg(t.solid).text_color(t.solid_foreground).hover(s => s.bg(t.solid).opacity(0.85));
  }

  /** The folder that a file is in: from the project on, if it is part of that. */
  folderOf(path: string) {
    const at = within(this.root, path);
    return at.slice(0, Math.max(0, at.lastIndexOf("/")));
  }
  /** What comes up where the pointer rests on a name, which may be cut short: all of it, and its folder below. */
  inFull(path: string) {
    return [baseName(path), this.folderOf(path)].filter(Boolean).map(folded).join("\n");
  }

  note(title: string, hint: string | null, t: Colors) {
    return v_flex().size_full().items_center().justify_center().gap(6).p(20)
      .child(div().text_color(t.muted).child(title))
      .when(Boolean(hint), el => el.child(div().text_size(12).text_color(t.dim).text_center().child(hint ?? "")));
  }

  hasPicture(item: Item | null) { return Boolean(item && item.kind !== "video" && (this.shown?.status === "ready" || versionShown(this.shown)) && this.shown?.file); }

  /** By one step, or between fitted and actual size, around the middle. */
  zoom(by: number | "toggle") {
    const { size, box } = this.framed ?? {};
    if (!size || !box) return;
    const { scale, fit } = laid(size, box, this.look);
    if (by === "toggle") this.look = this.look.scale === null && fit < 1 ? zoomed(size, box, this.look, 1) : FITTED;
    else this.look = zoomed(size, box, this.look, nextScale(scale, by));
  }

  /** A picture of that size in a box: the wheel or a drag moves it, and a pinch or the wheel with Ctrl or Cmd zooms.
   *  While a part is marked, a drag draws that instead, see drawPart(). */
  picture(id: string, seen: Seen & { paper?: boolean }, size: Box, box: Box, t: Colors) {
    const at = laid(size, box, this.look);
    const large = () => { const now = laid(size, box, this.look); return now.width > box.width || now.height > box.height; }; // more than one event may come before it is drawn again
    const inside = (e: { local_position?: { x: number; y: number }; bounds?: { width: number } }) => { // events count the window's pixels
      const k = box.width / (e.bounds?.width || box.width);
      return { k, x: (e.local_position?.x ?? 0) * k, y: (e.local_position?.y ?? 0) * k };
    };
    const zoomBy = (times: number, e: Parameters<typeof inside>[0], cx: Context) => { this.look = zoomed(size, box, this.look, laid(size, box, this.look).scale * times, inside(e)); cx.notify(); };
    const part = this.marking?.part && edges(this.marking.part, [at.width, at.height]);
    return div().id(`preview-${id}`).relative().flex_none().w(box.width).h(box.height).overflow_hidden()
      .when(!this.marking, el => el.cursor_pointer()).when(this.marking !== null, el => el.cursor_crosshair())
      .on_mouse_down("left", e => { const { k, x, y } = inside(e); this.grab = { x: e.position.x, y: e.position.y, k, at: { x, y }, from: pointIn(size, box, this.look, { x, y }), moved: false, over: false }; })
      .on_mouse_move((e, cx) => {
        const { grab } = this;
        if (!grab || grab.over || this.marking || e.pressed_button !== "left") return;
        const x = e.position.x - grab.x, y = e.position.y - grab.y, { k } = inside(e);
        if (!grab.moved && Math.hypot(x, y) < 4) return;
        Object.assign(grab, { x: e.position.x, y: e.position.y, moved: true }); // also of one that fits, and stays: a drag is no click
        if (!large()) return; // the look is also that of the pictures beside it
        this.look = moved(size, box, this.look, { x: x * k, y: y * k });
        cx.notify();
      })
      .on_click((_e, cx) => {
        const { grab } = this;
        this.grab = null;
        if (grab?.moved) return;
        if (this.marking) { this.marking.part = null; cx.notify(); return; }
        this.look = this.look.scale === null && at.fit < 1 ? zoomed(size, box, this.look, 1, grab?.at) : FITTED;
        cx.notify();
      })
      .on_scroll_wheel((e, cx) => {
        if (e.modifiers.control || e.modifiers.platform) { zoomBy(Math.exp(clamp(e.delta.y, -60, 60) / 200), e, cx); return; }
        if (!large()) return;
        const { k } = inside(e);
        this.look = moved(size, box, this.look, { x: e.delta.x * k, y: e.delta.y * k });
        cx.notify();
      })
      .on_pinch((e, cx) => zoomBy(1 + e.delta, e, cx))
      .child(image(seen.file!).absolute().left(at.left).top(at.top).w(at.width).h(at.height)
        .when(Boolean(seen.paper), el => el.bg("#ffffff").border(1).border_color(t.border))) // a page may have no background
      .when(Boolean(part), el => { // two lines: one of them can be seen on any picture
        const [left, top, right, bottom] = part as number[];
        return el.child(div().id("part").absolute().left(at.left + left!).top(at.top + top!).w(right! - left!).h(bottom! - top!).border(2).border_color(t.accent)
          .child(div().size_full().border(1).border_color("#ffffff")));
      });
  }
  /** From where the picture was pressed to the mouse, wherever that is in the window: beside the picture it is at its edge. */
  drawPart(e: MouseMoveEvent, cx: Context) {
    const { marking, grab, framed } = this;
    if (!marking || !grab || grab.over || !framed || e.pressed_button !== "left") return;
    const x = e.position.x - grab.x, y = e.position.y - grab.y;
    if (!grab.moved && Math.hypot(x, y) < 4) return;
    grab.moved = true;
    marking.part = [grab.from, pointIn(framed.size, framed.box, this.look, { x: grab.at.x + x * grab.k, y: grab.at.y + y * grab.k })];
    cx.notify();
  }

  /** The ticked pictures, next to each other or in rows, however they get largest. */
  compared(picks: Pick[], box: Box, t: Colors) {
    // All count as being as wide as the widest: then one scale does for all of them.
    const width = Math.max(...picks.map(p => p.seen?.w ?? 0)), gap = 8;
    const size = ({ seen }: Pick, cell: Box): Box => !width ? cell : { width, height: seen?.w && seen.h ? seen.h * width / seen.w : cell.height * width / cell.width };
    const { columns, cell } = tiled(picks.length, box, gap, CAPTION, cell => width ? Math.min(...picks.map(p => laid(size(p, cell), cell, FITTED).width)) : Math.min(cell.width, cell.height));
    this.framed = { size: size(picks.at(-1)!, cell), box: cell };
    const names = captions(picks, words.current, (path, version) => `${this.versionName(path, version)} · ${ago(version.mtime)}`);
    const cells = picks.map((pick, i) => v_flex().flex_none().w(cell.width)
      .child(div().id(`caption-${pick.key}`).h(CAPTION).flex_none().text_size(11).text_color(t.dim).truncate().tooltip(folded(names[i]!)).child(names[i]!))
      .child(pick.seen ? this.picture(`pick-${pick.key}`, { ...pick.seen, paper: pick.paper }, size(pick, cell), cell, t)
        : div().w(cell.width).h(cell.height).child(this.note(pick.seen === null ? words.broken : words.loading, null, t))));
    return v_flex().size_full().gap(gap).children(Array.from({ length: Math.ceil(cells.length / columns) }, (_, row) => h_flex().gap(gap).items_start().children(cells.slice(row * columns, (row + 1) * columns))));
  }

  /** What is below a picture: its pages or versions, comparing, and how large it is. */
  controls(shown: Shown | null, item: Item, box: Box, t: Colors) {
    const { size, box: frame } = this.framed!, { scale } = laid(size, frame, this.look), { before, at = 0 } = shown ?? {}, version = versionShown(shown);
    const tight = box.width < 340, pad = tight ? 4 : 8; // all of it just fits at 240
    const turn = (id: string, text: string, by: (by: number, cx: Context) => void) => [
      this.button(`${id}-prev`, "‹", t, cx => by(-1, cx), false, pad), div().min_w(0).truncate().text_size(12).text_color(t.muted).child(text), this.button(`${id}-next`, "›", t, cx => by(1, cx), false, pad)];
    const age = version && box.width >= 440 ? ` · ${ago(version.mtime)}` : "";
    return h_flex().h(PAGER).pt(8).w(box.width).flex_none().items_center().gap(tight ? 3 : 4)
      .when((shown?.pages ?? 0) > 1, el => el.children(turn("page", `${shown!.page} / ${shown!.pages}`, (by, cx) => this.turnPage(by, cx))))
      .when(Boolean(before?.length) && !this.picks, el => el.children(turn("version", `${tight ? "" : `${words.version} `}${at + 1} / ${before!.length + 1}${age}`, (by, cx) => this.turnVersion(by, cx))))
      .when(this.canCompare(item), el => el.child(this.bordered("compare", words.compare, t, cx => this.compare(cx), this.picks !== null, pad)))
      .when(this.canMark(item), el => el.child(this.bordered("mark", words.mark, t, cx => this.markPart(cx), this.marking !== null, pad)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(!this.picks ? !tight && this.marking && !this.marking.part ? words.drag : "" : !this.comparing() ? words.tick : this.picks.length < MOST_PICKS ? "" : words.most(MOST_PICKS)))
      .child(this.button("zoom-out", "−", t, () => this.zoom(-1), false, pad))
      .child(this.button("zoom", `${Math.round(scale * 100)}%`, t, () => this.zoom("toggle"), this.look.scale !== null, 4))
      .child(this.button("zoom-in", "+", t, () => this.zoom(1), false, pad));
  }

  /** Of one file, or of those that are ticked. */
  pictures(shown: Shown | null, item: Item, box: Box, t: Colors) {
    const room = { width: box.width, height: Math.max(40, box.height - PAGER) }, size = shown ? sizeOf(shown, room) : room;
    this.framed = { size, box: room };
    const view = shown ? this.picture("picture", shown, size, room, t) : this.compared(this.picks ?? [], room, t); // before the controls: they tell its size
    return v_flex().size_full().min_h(0).child(div().w(room.width).h(room.height).flex_none().child(view)).child(this.controls(shown, item, box, t));
  }

  video(item: Item, shown: Loaded, box: Box, t: Colors) {
    const { w: width = 1, h: height = 1 } = shown, scale = Math.min(1, box.width / width, box.height / height), w = Math.round(width * scale), h = Math.round(height * scale);
    return div().size_full().flex().items_center().justify_center().overflow_hidden()
      .child(div().id("preview-video").relative().flex_none().w(w).h(h).cursor_pointer().on_click((_e, cx) => this.external("open", item.path, cx))
        .child(image(shown.file!).w(w).h(h))
        .child(div().absolute().top(0).left(0).w(w).h(h).flex().items_center().justify_center()
          .child(div().size(48).flex().items_center().justify_center().rounded(24).bg(t.solid).opacity(0.9)
            .child(svg("mods/showcase/play.svg").size(20).text_color(t.solid_foreground)))));
  }

  text(shown: Shown, t: Colors) {
    return v_flex().size_full().min_h(0)
      .child(div().id("preview-text").flex_1().min_h(0).overflow_hidden()
        .on_mouse_down("left", () => { this.pressed = "text"; }) // comes before the one in render()
        .child(TextView.markdown(`text-${shown.key}`, shown.text ?? "").raw_html(false).selectable(true).scrollable(true)))
      .when(shown.cut, el => el.child(div().flex_none().pt(6).text_size(11).text_color(t.dim).child(words.cut)));
  }

  // What can't be previewed: what it is, and ways to get at it.
  card(item: Item, t: Colors) {
    return v_flex().size_full().items_center().justify_center().gap(6).p(12).overflow_hidden()
      .child(svg("mods/showcase/other.svg").size(44).text_color(t.dim))
      .child(div().max_w_full().pt(6).text_center().child(baseName(item.path)))
      .child(div().text_size(12).text_color(t.muted).child(`${bytes(item.size)} · ${stamp(item.mtime)}`))
      .child(h_flex().pt(6).gap(8).children(this.pathButtons(item, t)));
  }

  pathButtons(item: Item, t: Colors) {
    return [
      this.bordered("copy", words.copy, t, cx => { cx.write_to_clipboard(native(item.path)); notify({ title: "Showcase", body: words.copied, level: "success", timeout: 2000 }); }),
      this.bordered("reveal", window()?.platform === "macos" ? "Finder" : words.folder, t, cx => this.external("reveal", item.path, cx)),
    ];
  }

  /** A bar with a knob. The state knows where that is, also while it is dragged; `at` is where it belongs else. */
  slider(state: SliderState, at: number, held: boolean, t: Colors) {
    if (!held && Math.abs(Number(state.value()) - at) > state.step_value() / 2) state.set_value(at);
    return Slider.new(state).child(SliderTrack.new(state).flex().items_center().h(20).w_full().cursor_pointer()
      .child(SliderIndicator.new(state).relative().w_full().h(4).rounded(2).bg(t.border).range_style(fill => fill.rounded(2).bg(t.accent))
        .child(SliderThumb.new(state).size(12).rounded(6).bg(t.accent).ml(-6).top(-4))));
  }

  player(shown: Loaded, box: Box, t: Colors) {
    const { duration = 0 } = shown, at = this.held ?? this.position(), part = duration ? at / duration : 0;
    const width = Math.max(80, Math.min(560, box.width - 24)), tall = clamp(box.height - 110, 24, 120), side = (width - 40) / 2;
    const peaks: number[] = shown.peaks?.length ? shown.peaks : Array(BARS).fill(8);
    // As wide as the longest time gets: digits differ in width, and the bar would change its length with them.
    const time = (seconds: number) => div().w(clock(duration).length * 7.5).flex_none().whitespace_nowrap().text_size(12).child(clock(seconds));
    return v_flex().size_full().items_center().justify_center().gap(12)
      .when(box.height >= 110, el => el.child(h_flex().id("wave").w(width).h(tall).items_center().justify_between().cursor_pointer()
        .on_mouse_down("left", (e, cx) => {
          if (!e.local_position || !e.bounds) return;
          this.seek(e.local_position.x / e.bounds.width * duration, cx);
          cx.notify();
        })
        .children(peaks.map((peak, i) => div().flex_none().rounded(1).w(Math.max(1, width / peaks.length - 2))
          .h(Math.max(2, peak / 100 * tall)).bg((i + 0.5) / peaks.length <= part ? t.accent : t.border)))))
      .child(h_flex().w(width).flex_none().gap(10).items_center()
        .child(time(at).text_color(t.muted))
        .child(div().flex_1().min_w(0).child(this.slider(this.seekBar, part, this.held !== null, t)))
        .child(time(duration).text_right().text_color(t.dim)))
      .child(h_flex().w(width).flex_none().items_center()
        .child(div().w(side).flex_none())
        .child(div().id("play").size(40).flex_none().flex().items_center().justify_center().rounded(20).bg(t.solid).cursor_pointer()
          .hover(s => s.opacity(0.85)).on_click((_e, cx) => { this.toggle(cx); cx.notify(); })
          .child(svg(`mods/showcase/${this.sound.playing ? "pause" : "play"}.svg`).size(18).text_color(t.solid_foreground)))
        .child(h_flex().w(side).flex_none().items_center().justify_end().gap(4)
          .child(div().id("mute").size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { this.setVolume({ ...volume, muted: !volume.muted }, cx); cx.notify(); })
            .child(svg(`mods/showcase/${volume.muted ? "muted" : "volume"}.svg`).size(16).text_color(t.muted)))
          .when(side >= 90, el => el.child(div().w(Math.min(88, side - 32)).flex_none().child(this.slider(this.volumeBar, volume.muted ? 0 : volume.level, this.before !== null, t))))));
  }

  preview(item: Item | null, box: Box, t: Colors): Element {
    if (!item) return this.empty(t);
    if (this.comparing()) return this.pictures(null, item, box, t);
    const shown = this.shown;
    if (!shown || shown.status === "loading") return this.note(words.loading, null, t);
    if (shown.status === "error" && !versionShown(shown)) return this.note(words.broken, shown.needs ? words.needs(shown.needs) : words.brokenHint, t);
    if (item.kind === "sound") return this.player(shown, box, t);
    if (item.kind === "video") return this.video(item, shown, box, t);
    if (shown.text !== undefined) return this.text(shown, t);
    if (!shown.file) return this.card(item, t);
    return this.pictures(shown, item, box, t);
  }

  empty(t: Colors) {
    if (this.status === "remote" || this.status === "wsl") return this.note(words[this.status], null, t);
    if (this.status === "error") return this.note(words.unreadable, this.error, t);
    if (this.status === "loading") return this.note(words.looking, null, t);
    return this.note(words.none, words.noneHint, t);
  }

  details(item: Item, tight: boolean, t: Colors) {
    const shown = this.shown, carded = item.kind === "other" && shown?.status === "ready" && !shown.file && shown.text === undefined;
    const version = this.comparing() ? null : versionShown(shown), seen = version ? shown : shown?.now ?? shown; // among others it is about the file as it is now
    const size = seen?.w && (item.kind === "image" || item.kind === "video") ? (shown?.own ?? [seen.w, seen.h]).join("×") : null;
    const { size: length, mtime } = version ?? item;
    const facts = [size, shown?.firstOnly ? words.firstOnly : null, shown?.duration ? clock(shown.duration) : null, bytes(length), ago(mtime)];
    return h_flex().h(DETAILS).flex_none().px(12).gap(6).items_center().border_t(1).border_color(t.border)
      .child(v_flex().id("name").flex_1().min_w(0).tooltip(this.inFull(item.path))
        .child(div().truncate().child(baseName(item.path)))
        .child(div().truncate().text_size(11).text_color(t.dim).child(facts.filter(Boolean).join(" · "))))
      .when(Boolean(this.partner()), el => el.child(this.mainButton("hand", this.marking?.part ? words.handPart : words.hand, t, cx => this.handOver(item, cx))))
      .when(!tight && !carded, el => el.children(this.pathButtons(item, t)))
      .when(opens(item.path), el => el.child(this.bordered("app", words.open, t, cx => this.external("open", item.path, cx))));
  }

  row(row: Row, t: Colors) {
    const { item } = row, on = this.chosen(row), thumb = this.thumbs[keyOf(item)], under = this.folderOf(item.path);
    return h_flex().id(`row-${item.path}`).h(ROW).flex_none().px(8).gap(10).items_center().rounded(6).cursor_pointer().tooltip(this.inFull(item.path))
      .when(on, el => el.bg(t.selected)).when(!on, el => el.hover(s => s.bg(t.hover)))
      .drag_paths([native(item.path)])
      .on_click((_e, cx) => { this.choose(row, cx); cx.notify(); })
      .child(div().size(36).flex_none().flex().items_center().justify_center().rounded(4).overflow_hidden().bg(t.raised)
        .child(thumb ? image(thumb).size(36).when(item.kind === "doc", el => el.bg("#ffffff")) : svg(`mods/showcase/${item.kind}.svg`).size(16).text_color(t.dim)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().child(baseName(item.path)))
        .when(Boolean(under), el => el.child(div().truncate().text_size(11).text_color(t.dim).child(under))))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(item.mtime)))
      .when(this.picks !== null, el => el.child(this.tickBox(row, t)));
  }
  /** Below its file, a little to the right. */
  versionRow(row: Row & { version: Version }, t: Colors) {
    const { version, n } = row, on = this.chosen(row), thumb = this.thumbs[keyOf(copyOf(version))];
    return h_flex().id(`row-${version.file}`).h(ROW).flex_none().pl(32).pr(8).gap(10).items_center().rounded(6).cursor_pointer()
      .when(on, el => el.bg(t.selected)).when(!on, el => el.hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => { this.choose(row, cx); cx.notify(); })
      .child(div().size(36).flex_none().flex().items_center().justify_center().rounded(4).overflow_hidden().bg(t.raised)
        .child(thumb ? image(thumb).size(36) : svg("mods/showcase/image.svg").size(16).text_color(t.dim)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${words.version} ${n}`))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(version.mtime)))
      .child(this.tickBox(row, t));
  }

  /** The box to tick, with room around it to hit it. */
  tickBox(row: Row, t: Colors) {
    const { item, version } = row, on = Boolean(this.picks?.some(p => p.path === item.path && p.version?.file === version?.file)), full = !on && (this.picks?.length ?? 0) >= MOST_PICKS;
    return div().id(`tick-${version?.file ?? item.path}`).size(32).mr(-6).flex_none().flex().items_center().justify_center().when(full, el => el.opacity(0.4).cursor_not_allowed())
      .on_click((_e, cx) => { cx.stop_propagation(); if (full) return; this.choose(row, cx); this.mark(item, cx, version); cx.notify(); })
      .child(div().size(16).flex().items_center().justify_center().rounded(4).border(1).text_size(11)
        .border_color(on ? t.solid : t.dim).when(on, el => el.bg(t.solid).text_color(t.solid_foreground).child("✓")));
  }

  render(cx: Context) {
    const where = place(this.source);
    if (where) this.source = where.pane;
    const tab = focused()?.tab;
    if (!checking() && tab) {
      const box = `${own()}/${OPEN}/${tab.replace(/[^\w-]/g, "_")}`, pane = panes().find(p => p.mod === "showcase" && p.tab === tab)?.pane;
      if (box !== this.box || pane !== this.pane) { Object.assign(this, { box, pane }); this.boxWatch?.cancel(); }
      // A new pane takes the keyboard. Nobody asked for that when an agent opened it: give it back.
      const from = this.from;
      this.from = null;
      if (from && pane && focused()?.pane === pane) cx.spawn(async () => { try { run("pane.focus", { pane: from }); } catch { /* closed since */ } });
    }
    if (!checking() && where && (where.cwd !== this.where?.cwd || where.machine !== this.where?.machine)) this.moveTo(where, cx);
    const t = theme() as Colors, overlay = props()?.overlay;
    const size = this.size ?? { width: 420, height: 700 };
    const list = this.rows(), item = this.current(), have = new Set(this.all().map(i => i.kind));
    const narrow = size.width < 340, project = narrow ? "" : this.root ? baseName(this.root) || "/" : "Showcase";
    const pad = size.width >= 380 ? 8 : have.size < KINDS.length ? 5 : 3; // the header's buttons just fit at 300
    const rows = item ? clamp(Math.round(size.height * 0.36), ROW + 12, list.length * ROW + 12) : 0;
    const choice = Boolean(item) && this.shared().length > 0; // without these both orders are the same
    const box = { width: size.width - 24, height: size.height - HEADER - DETAILS - (choice ? ORDER : 0) - rows - 24 };
    return v_flex().id("showcase").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13).opacity(this.worded ? 1 : 0)
      .track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => {
        this.inText = this.pressed === "text"; // the text keeps the keyboard, to copy from it
        this.pressed = null;
        if (!this.inText) this.handle.focus();
      })
      .on_window_mouse_up("left", () => { if (this.grab) this.grab.over = true; }) // the click comes before this or after it
      .when(this.marking !== null, el => el.on_window_mouse_move((e, cx) => this.drawPart(e, cx)))
      .on_drop((e, cx) => cx.spawn(async cx => { for (const path of e.paths) await this.open(path, cx); }))
      .on_size_change((s, cx) => {
        const zoom = Number(settings()?.zoom) || 1;
        this.size = { width: s.width / zoom, height: s.height / zoom };
        cx.notify();
      })
      .child(h_flex().h(HEADER).flex_none().px(narrow ? 8 : 12).gap(2).items_center().border_b(1).border_color(t.border)
        .child(div().id("project").flex_1().min_w(0).truncate().text_color(t.muted).when(Boolean(project && this.root), el => el.tooltip(folded(this.root!))).child(project))
        .child(h_flex().id("filters").flex_initial().min_w(0).gap(2).overflow_x_scroll()
          .children((["all", ...KINDS.map(k => k.id).filter(id => id === this.filter || have.has(id))] as Filter[])
            .map(id => this.button(`filter-${id}`, words[id], t, cx => { this.filter = id; this.endAll(); this.settle(cx); }, this.filter === id, pad))))
        .child(div().w(1).h(16).mx(narrow ? 3 : 6).flex_none().bg(t.border))
        .child(this.button("follow", narrow ? words.followShort : words.follow, t, cx => {
          this.follow = !this.follow;
          this.endAll();
          this.settle(cx);
        }, this.follow, pad))
        .when(Boolean(overlay), el => el.child(this.button("close", words.close, t, () => closeOverlay(overlay)))))
      .child(div().flex_1().min_h(0).p(12).child(this.preview(item, box, t)))
      .when(Boolean(item), el => el.child(this.details(item!, size.width < 400, t))
        .when(choice, el => el.child(h_flex().id("order").h(ORDER).flex_none().px(narrow ? 8 : 12).gap(2).items_center().justify_end().border_t(1).border_color(t.border)
          .children((["updated", "shared"] as Order[]).map(to => this.button(`order-${to}`, words[to], t, cx => this.setOrder(to, cx), (order ?? "updated") === to)))))
        .child(v_flex().id("list").h(rows).flex_none().p(6).when(!choice, el => el.border_t(1).border_color(t.border))
          .overflow_y_scroll().track_scroll(this.listScroll)
          .children(list.map(r => r.version ? this.versionRow({ ...r, version: r.version }, t) : this.row(r, t)))));
  }
}
