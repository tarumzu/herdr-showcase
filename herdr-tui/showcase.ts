// Showcase in Herdr's TUI.
//   node showcase.ts open            opens the pane beside the focused one, or goes to it
//   node showcase.ts view [folder]   what runs in that pane
import { execFile, spawnSync } from "node:child_process";
import type { FSWatcher } from "node:fs";
import { mkdirSync, readFileSync, statSync, watch, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HTML, KINDS, MARKDOWN, SVG, WORDS, backslashes, clamp, copied, drawnAs, errorText, findVersions, isKept, kindOf, missingFrom, named, opens, partner, showVersion, skipped, slashes, typed, volumeAt, volumeFrom, volumeStep, volumeText, windowsMedia } from "../herdr-app/src/common.ts";
import type { Item, Lang, Loaded, Ran, Seen, Shown, Volume } from "../herdr-app/src/common.ts";
import type { Act, Filter, Frame, Hit, Place, TerminalEvent, View } from "./draw.ts";
import { FILTERS, blocks, bold, dim, frame, kitty, read, rekitty, unkitty, wrap } from "./draw.ts";

const WINDOWS = process.platform === "win32", join = WINDOWS ? (...parts: string[]) => slashes(path.join(...parts)) : path.join;
const MOD = join(path.dirname(fileURLToPath(import.meta.url)), "../herdr-app/mods/showcase"), MEDIA = join(MOD, "media.sh");
const STATE = process.env.HERDR_PLUGIN_STATE_DIR || join(homedir(), ".local/state/herdr/plugins/tarumzu.showcase");
const CACHE = join(STATE, "cache"), CLOSED = join(CACHE, `closed-${process.pid}`);
const HERDR = process.env.HERDR_BIN_PATH || "herdr", TAB = process.env.HERDR_TAB_ID, ME = process.env.HERDR_PANE_ID;
const PLAYER_START = 250; // ms from asking for a player until it is heard
const VOLUME = join(STATE, "volume"); // the players look at it while they play
const paneFile = join(STATE, "panes", (TAB ?? "none").replace(/[^\w-]/g, "_"));

const run = (command: string, args: (string | number)[]) => new Promise<string>((done, fail) => {
  execFile(command, args.map(String), { timeout: 60000, maxBuffer: 1 << 26 }, (error, out) => error ? fail(error) : done(out));
});
const onWindows = WINDOWS && windowsMedia(MOD, join(STATE, "bin"), (program, args, timeout) => new Promise<Ran>((done, fail) => {
  execFile(program, args, { timeout, maxBuffer: 1 << 26, windowsHide: true }, (error, stdout, stderr) => error && typeof error.code !== "number" ? fail(error) : done({ code: Number(error?.code ?? 0), stdout, stderr }));
}));
async function media(...args: (string | number)[]) {
  if (!onWindows) return run("sh", [MEDIA, ...args]);
  const r = await onWindows(args.map(String));
  if (r.code) throw new Error(r.stderr.trim() || "failed");
  return r.stdout;
}
const savedVolume = (now?: Volume) => { try { return volumeFrom(readFileSync(VOLUME, "utf8"), now); } catch { return now ?? volumeFrom(""); } };
type Pane = { pane_id: string; tab_id: string; agent?: string | null; agent_status?: string; focused?: boolean; cwd: string; foreground_cwd?: string };
const panes = async (): Promise<Pane[]> => JSON.parse(await run(HERDR, ["pane", "list"])).result.panes;

if (process.argv[2] === "open") await open(); else await view(process.argv[3]);

async function open() {
  const mine = (() => { try { return readFileSync(paneFile, "utf8"); } catch { return null; } })();
  if (mine && (await panes()).some(p => p.pane_id === mine && p.tab_id === TAB)) await run(HERDR, ["plugin", "pane", "focus", mine]);
  else await run(HERDR, ["plugin", "pane", "open", "--plugin", process.env.HERDR_PLUGIN_ID ?? "", "--entrypoint", WINDOWS ? "view-windows" : "view", "--target-pane", ME ?? "", "--direction", "right", "--no-focus"]);
}

async function view(folder?: string) {
  const put = (s: string) => process.stdout.write(s);
  const lang: Lang = await media("language").then(out => out.trim() === "ja", () => false) ? "ja" : "en", words = WORDS[lang], mac = process.platform === "darwin";
  const v: View = { lang, words, mac, all: [], list: [], filter: "all", follow: true, status: "loading", root: null, item: null, shown: null, from: 0, scroll: 0, position: 0, playing: false, volume: savedVolume(), message: null, blocks: null, lines };
  const sound: { from: number; startedAt: number; pid: string | null; turn: number } = { from: 0, startedAt: 0, pid: null, turn: 0 };
  const style = join(STATE, "pictures"); // "blocks" if chosen with b
  let cell: { w: number; h: number } | null = null, graphics: boolean | null = null, coarse = (() => { try { return readFileSync(style, "utf8") === "blocks"; } catch { return false; } })();
  let drawn: string[] = [], last: Frame = { rows: [], hits: [] }, mode = "deep", watcher: FSWatcher | null = null, source: string | null = null;
  let held: { hit: Hit; x: number; before: number; to?: number } | null = null, waiting = false; // a bar, while the mouse has it
  let scanning = false, again = false, restUntil = 0, queued = false, quiet: NodeJS.Timeout | undefined;
  let picture: { key: string; sent?: boolean } | null = null; // what is on the screen: its key, and whether it was sent to the terminal
  const id = 1 + process.pid % 1000000;

  mkdirSync(path.dirname(paneFile), { recursive: true });
  if (ME) writeFileSync(paneFile, ME);
  await media("sweep", CACHE).catch(() => null);

  // ---- drawing

  let wrapped: { key: string; lines: string[] } | null = null;
  function lines(cols: number) {
    const key = `${v.shown?.key} ${cols}`, marked = MARKDOWN.test(v.item?.path ?? "");
    if (wrapped?.key !== key) wrapped = { key, lines: wrap(v.shown?.text ?? "", cols).map(l => marked ? /^#{1,6} /.test(l) ? bold(l) : /^(```|---+$|> )/.test(l) ? dim(l) : l : l) };
    return wrapped.lines;
  }

  function draw() {
    if (queued) return;
    queued = true;
    setImmediate(() => { queued = false; paint(); });
  }

  function paint() {
    const W = process.stdout.columns || 80, H = process.stdout.rows || 24;
    v.position = held?.to ?? position();
    last = frame(v, W, H);
    v.scroll = clamp(v.scroll, 0, last.most ?? 0);
    let out = "";
    const want = last.box && v.shown?.file ? `${v.shown.key} ${v.shown.file} ${last.box.cols}x${last.box.rows}${coarse ? " blocks" : ""}` : null;
    if (picture && picture.key !== want) { if (picture.sent) out += unkitty(id); picture = null; if (v.blocks) { v.blocks = null; last = frame(v, W, H); } }
    last.rows.forEach((row, y) => { if (row !== drawn[y]) out += `\x1b[${y + 1};1H\x1b[K${row}\x1b[0m`; });
    drawn = last.rows;
    if (out) put(`\x1b[?2026h${out}\x1b[?2026l`);
    if (want && last.box && !picture) { picture = { key: want }; place(want, last.box).catch(() => null); }
  }

  /** Makes the picture as large as fits, but not larger than it is, and lays it over the preview. */
  async function place(key: string, box: Place) {
    const { file: from, w: width, h: height } = v.shown ?? {}, c = cell ?? { w: 10, h: 20 }, small = coarse || graphics === false;
    const px = small ? { w: box.cols, h: box.rows * 2 } : { w: (box.cols - 2) * c.w, h: box.rows * c.h };
    if (!from || !width || !height) return;
    const scale = Math.min(1, px.w / width, px.h / height), w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    const file = `${from}.${w}x${h}`;
    if (small) {
      await media("bitmap", from, `${file}.bmp`, w, h);
      if (picture?.key !== key) return;
      v.blocks = blocks(readFileSync(`${file}.bmp`));
      return draw();
    }
    await media("thumb", from, `${file}.png`, Math.max(w, h));
    if (picture?.key !== key) return; // something else was chosen meanwhile
    const cols = Math.ceil(w / c.w), rows = Math.ceil(h / c.h);
    picture.sent = true;
    // Without the size of a cell it can't be exact, so the terminal is told how many to fill.
    const at = `\x1b[${box.y + 1 + Math.floor((box.rows - rows) / 2)};${box.x + 1 + Math.floor((box.cols - cols) / 2)}H`, size = cell ? "" : `c=${cols},r=${rows},`;
    put(at + kitty(readFileSync(`${file}.png`), id, size));
    // On Linux kitty often leaves the place empty until something else is drawn, so it is put there again.
    for (const ms of [150, 800]) setTimeout(() => { if (picture?.key === key) put(at + rekitty(id, size)); }, ms);
  }

  function say(message: string) {
    v.message = message;
    clearTimeout(quiet);
    quiet = setTimeout(() => { v.message = null; draw(); }, 2500);
    draw();
  }

  // ---- files

  function fail(error: unknown) {
    Object.assign(v, { status: "error", all: [], error: errorText(error) });
    settle();
  }

  async function scan() {
    if (scanning) { again = true; return; }
    scanning = true;
    const start = Date.now();
    try {
      do {
        again = false;
        const root: string | null = v.root;
        if (!root) return;
        const out = await media("scan", root, mode, CACHE, ...KINDS.map(k => k.types.replaceAll(" ", ",")));
        if (root !== v.root) { again = true; continue; }
        v.all = out.split("\n").filter(Boolean).map(line => {
          const [mtime, size, ...rest] = line.split("\t"), file = rest.join("\t");
          return { path: file, mtime: Number(mtime), size: Number(size), kind: kindOf(file) ?? "other" };
        });
        v.status = "ready";
        settle();
        stash();
      } while (again);
    } catch (error) { fail(error); } finally {
      scanning = false;
      restUntil = Date.now() + 3 * (Date.now() - start); // a big project isn't searched all the time
    }
  }

  /** Keeps a copy of each picture, to compare it with once it has changed. */
  const stashed = new Set<string>();
  function stash() {
    const todo = v.all.filter(i => i.kind === "image" && isKept(i.path) && !stashed.has(keyOf(i)));
    for (const item of todo) stashed.add(keyOf(item));
    if (todo.length) media("stash", CACHE, ...todo.flatMap(item => [item.path, keyOf(item)])).catch(() => null);
  }

  /** Of a folder that is moved in or out only its own name is reported, not the files in it. */
  function matters(root: string, name: string) {
    const at = join(root, name);
    if (skipped(root, at)) return false;
    if (kindOf(name) || v.all.some(i => i.path.startsWith(`${at}/`))) return true;
    try { return statSync(at).isDirectory(); } catch { return false; }
  }

  async function moveTo(dir: string) {
    const [root = "", how = "deep"] = (await media("root", dir)).trim().split("\n");
    if (root === v.root) return;
    Object.assign(v, { root, status: "loading", all: [], follow: true, filter: "all", from: 0 });
    mode = how;
    settle();
    watcher?.close();
    watcher = null;
    // Before the scan, or a file made in between is missed. A home folder or a disk is only looked at now and then.
    // Node.js would look at every file there is to watch a folder on Linux, node_modules too.
    if (mode === "deep" && (mac || WINDOWS)) try {
      let due: NodeJS.Timeout | null = null;
      watcher = watch(root, { recursive: true }, (_event, name) => {
        if (due || (name && !matters(root, name))) return;
        due = setTimeout(() => { due = null; scan(); }, 300);
      });
      watcher.on("error", () => { watcher?.close(); watcher = null; });
    } catch { watcher = null; }
    await scan();
  }

  /** The folder of the pane that was used last in this tab. */
  async function whereabouts() {
    const others = (await panes()).filter(p => p.tab_id === TAB && p.pane_id !== ME);
    const from = others.find(p => p.focused) ?? others.find(p => p.pane_id === source) ?? others[0];
    if (!from) return;
    source = from.pane_id;
    await moveTo(from.foreground_cwd || from.cwd);
  }

  // ---- choosing

  /** After the files, the filter or following changed: what is listed, and what is shown. */
  function settle() {
    v.list = v.all.filter(i => v.filter === "all" || i.kind === v.filter);
    const was = v.item?.path, now = v.list.find(i => i.path === was);
    // A new file never cuts off a sound that is playing, or takes a bar away from the pointer: then it waits.
    waiting = Boolean(held) && !v.playing;
    if (now && (v.playing || held)) show(now); else show(v.follow || !now ? v.list[0] ?? null : now);
  }

  function show(item: Item | null) {
    v.item = item;
    const key = item ? keyOf(item) : "";
    if ((v.shown?.key ?? "") !== key) {
      stop();
      sound.from = 0;
      held = null;
      v.scroll = 0;
      const shown: Shown = { key, status: "loading" };
      v.shown = item ? shown : null;
      if (item) load(item, key).then(got => { Object.assign(shown, got, { status: "ready" }); }, error => { Object.assign(shown, { status: "error", needs: missingFrom(error) }); })
        .then(() => { draw(); return findVersions(media, CACHE, item, shown); }).then(draw, () => null);
    }
    draw();
  }

  async function load(item: Item, key: string): Promise<Loaded> {
    const out = join(CACHE, key);
    const look = async () => { const [w, h, duration, ownW, ownH] = (await media("look", item.path, `${out}.png`, 1600, 30)).trim().split(" ").map(Number); return { file: `${out}.png`, w, h, duration, own: ownW && ownH ? [ownW, ownH] : null }; };
    const text = async () => { const got = await media("text", item.path), at = got.indexOf("\n"); return { text: got.slice(at + 1).trimEnd(), cut: got.slice(0, at) === "cut" }; };
    if (item.kind === "image") {
      if (SVG.test(item.path) && !WINDOWS) return look();
      if (SVG.test(item.path)) return text(); // nothing on Windows draws it here
      return copyToShow(item.path, key);
    }
    if (item.kind === "sound") {
      const copy = copied(item.path, WINDOWS) ? `${out}.wav` : null, [seconds, peaks = ""] = (await media("wave", item.path, 72, copy ?? "")).split("\n");
      const bars = peaks.trim().split(" ").filter(Boolean).map(Number);
      return { play: copy ?? item.path, duration: Number(seconds), peaks: bars.length ? bars : Array(72).fill(8) };
    }
    if (item.kind === "video") return look();
    if (item.kind === "other") return {};
    const how = drawnAs(item.path);
    if (how === "pages") return page(item, key, 1);
    if (how === "look") try {
      return { ...await look(), firstOnly: !HTML.test(item.path) };
    } catch (error) { if (!HTML.test(item.path)) throw error; } // nothing on Linux and Windows draws a page: its text, then
    return text();
  }

  async function copyToShow(from: string, name: string): Promise<Seen> {
    const out = join(CACHE, name);
    if (SVG.test(from)) { const [w, h] = (await media("look", from, `${out}.png`, 1600, 30)).trim().split(" ").map(Number); return { file: `${out}.png`, w, h }; }
    const [, file, w, h] = (await media("full", from, out)).trim().match(/^(.*) (\d+) (\d+)$/)!;
    return { file: join(CACHE, file!), w: Number(w), h: Number(h) };
  }

  async function page(item: Item, key: string, n: number): Promise<Loaded> {
    const file = join(CACHE, `${key}.p${n}.png`), [w, h, at, pages] = (await media("page", item.path, file, n)).trim().split(" ").map(Number);
    return { file, w, h, page: at, pages };
  }

  async function turn(by: number) {
    const { shown, item } = v, now = shown?.want ?? shown?.page;
    if (shown?.before) { await showVersion(shown, (shown.at ?? 0) + by, (file, name) => copyToShow(join(CACHE, file), name)); draw(); return; }
    if (!shown || !item || !now) return;
    const n = clamp(now + by, 1, shown.pages ?? 1);
    if (n === now) return;
    shown.want = n;
    const next = await page(item, shown.key, n).catch(() => null);
    if (next && shown.want === n) { Object.assign(shown, next); draw(); }
  }

  function step(by: number) {
    if (!v.list.length) return;
    v.follow = false;
    show(v.list[clamp((v.item ? v.list.indexOf(v.item) : -1) + by, 0, v.list.length - 1)]!);
  }

  // ---- sound

  function position() {
    const end = v.shown?.duration ?? 0;
    return clamp(v.playing ? sound.from + Math.max(0, Date.now() - sound.startedAt) / 1000 : sound.from, 0, end);
  }

  async function play(from = position()) {
    const { play: file, duration = 0, status } = v.shown ?? {};
    if (v.item?.kind !== "sound" || status !== "ready" || !file) return;
    stop();
    const now = ++sound.turn;
    if (from >= duration - 0.05) from = 0;
    Object.assign(sound, { from, startedAt: Date.now() + PLAYER_START });
    v.playing = true;
    v.volume = savedVolume(v.volume);
    draw();
    try {
      const pid = (await media("play", file, from, CLOSED, VOLUME)).trim();
      if (sound.turn === now) sound.pid = pid; else await media("stop", pid); // stopped or moved meanwhile
    } catch (error) { if (sound.turn === now) v.playing = false; complain(error, words.cantPlay); }
  }

  function stop() {
    sound.from = position();
    v.playing = false;
    sound.turn++;
    if (sound.pid) media("stop", sound.pid).catch(() => null);
    sound.pid = null;
  }

  function seek(to: number) {
    const end = v.shown?.duration ?? 0;
    to = clamp(to, 0, end);
    if (v.playing && to < end - 0.05) { play(to); return; } // from the end it would start over
    if (v.playing) stop();
    sound.from = to;
    draw();
  }

  function setVolume(to: Volume) {
    v.volume = to;
    try { writeFileSync(VOLUME, `${volumeText(to)}\n`); } catch (error) { say(errorText(error)); }
  }

  // ---- input

  const complain = (error: unknown, what: string) => { const program = missingFrom(error); say(program ? words.needs(program) : what); };
  const external = (what: "open" | "reveal", file: string) => media(what, file).catch(error => complain(error, words.cantOpen));
  // Without a program for it, the terminal is asked.
  const copy = (file: string) => media("copy", file).catch(() => put(`\x1b]52;c;${Buffer.from(file).toString("base64")}\x07`)).then(() => say(words.copied));
  /** Types the file's path into the terminal beside this one, and leaves the rest to the person: nothing is sent. */
  async function handOver(file: string) {
    const here = (await panes()).filter(p => p.tab_id === TAB && p.pane_id !== ME), to = partner(here, here.find(p => p.pane_id === source), p => Boolean(p.agent));
    const text = typed(WINDOWS ? backslashes(file) : file, WINDOWS);
    if (!to || !text) return say(words.cantHand);
    if (to.agent_status === "blocked") return say(words.asking); // what is typed now could answer its question
    // Agents take a path that is pasted for the picture itself, but only if it is pasted alone. A shell may not know what a paste is.
    const about = named(file, slashes(to.foreground_cwd || to.cwd)), pastes = [text, about && (WINDOWS ? backslashes(about) : about)].filter(Boolean);
    await run(HERDR, ["pane", "send-text", to.pane_id, to.agent ? pastes.map(text => `\x1b[200~${text}\x1b[201~`).join("") : text]);
    if (to.agent) await run(HERDR, ["agent", "focus", to.pane_id]);
  }
  function act(what: Act, { part = 0, before = v.volume.level, by = 0, path: file, id: filter }: { part?: number; before?: number; by?: number; path?: string; id?: Filter } = {}) {
    const { item, shown } = v, isSound = item?.kind === "sound";
    if (["mute", "louder", "quieter"].includes(what)) v.volume = savedVolume(v.volume); // another pane may have changed it
    if (what === "next") step(1);
    else if (what === "prev") step(-1);
    else if (what === "select") { v.follow = false; show(v.list.find(i => i.path === file) ?? v.item); }
    else if (what === "play" && isSound) { if (v.playing) stop(); else play(); }
    else if (what === "seek" && isSound) seek(part * (shown?.duration ?? 0));
    else if (what === "mute" && isSound) setVolume({ ...v.volume, muted: !v.volume.muted });
    else if (what === "volume" && isSound) setVolume(volumeAt(part * 100, before));
    else if ((what === "louder" || what === "quieter") && isSound) setVolume(volumeStep(v.volume, what === "louder" ? 10 : -10));
    else if (what === "back" || what === "forth") { const way = what === "back" ? -1 : 1; if (isSound) seek(position() + way * 5); else if ((shown?.pages ?? 0) > 1 || shown?.before) turn(way); }
    else if (what === "page") turn(by);
    else if (what === "scroll") v.scroll += by;
    else if (what === "open" && item) external(opens(item.path) ? "open" : "reveal", item.path);
    else if (what === "reveal" && item) external("reveal", item.path);
    else if (what === "copy" && item) copy(item.path);
    else if (what === "hand" && item) handOver(item.path).catch(() => say(words.cantHand));
    else if (what === "filter") {
      const have = FILTERS.filter(f => f === "all" || v.all.some(i => i.kind === f));
      v.filter = filter ?? have[(have.indexOf(v.filter) + 1) % have.length]!;
      v.from = 0;
      settle();
    } else if (what === "follow") { v.follow = !v.follow; settle(); }
    else if (what === "blocks") { coarse = !coarse; writeFileSync(style, coarse ? "blocks" : "pictures"); }
    else if (what === "quit") quit();
    draw();
  }

  const half = () => Math.max(1, Math.floor((last.box?.rows ?? (process.stdout.rows || 24) / 2) / 2));
  const KEYS: Record<string, Act> = { down: "next", j: "next", up: "prev", k: "prev", left: "back", h: "back", right: "forth", o: "open", enter: "open", r: "reveal", c: "copy", y: "copy", f: "filter", tab: "filter", l: "follow", b: "blocks", m: "mute", a: "hand", "+": "louder", "=": "louder", "-": "quieter", q: "quit" };
  // On a bar its first and last cell are its ends. The bars of a waveform have a width.
  const partOf = (hit: Hit, x: number) => clamp(hit.bar ? (x - hit.x0) / (hit.x1 - hit.x0 - 1) : (x - hit.x0 + 0.5) / (hit.x1 - hit.x0), 0, 1);
  function letGo() {
    held = null;
    if (waiting) settle();
  }

  function on(e: TerminalEvent) {
    if ("key" in e) {
      if (held) letGo(); // the terminal didn't say so
      if (e.key === "space") act(v.item?.kind === "sound" ? "play" : v.item?.kind === "video" ? "open" : "none");
      else if (e.key === "pagedown" || e.key === "pageup") act("scroll", { by: e.key === "pageup" ? -half() : half() });
      else if (Object.hasOwn(KEYS, e.key)) act(KEYS[e.key]!);
    } else if ("cell" in e) { if (e.cell.w > 0 && e.cell.h > 0) cell = e.cell; }
    else if ("graphics" in e) graphics = e.graphics;
    else if ("asked" in e) { graphics ??= false; ready(); } // it answers this last, so it doesn't know the others
    else if ("wheel" in e) {
      if (v.shown?.text !== undefined && e.y < 2 + (process.stdout.rows || 24) * 0.6) act("scroll", { by: e.wheel * 3 });
      else act(e.wheel > 0 ? "next" : "prev");
    } else if ("click" in e) {
      const hit = last.hits.find(h => h.y === e.y && e.x >= h.x0 && e.x < h.x1), before = savedVolume(v.volume).level;
      held = hit && (hit.act === "seek" || hit.act === "volume") ? { hit, x: e.x, before } : null;
      if (hit) act(hit.act, { ...hit, before, part: partOf(hit, e.x) });
    } else if ("drag" in e) {
      if (!held || e.x === held.x) return;
      held.x = e.x;
      const part = partOf(held.hit, e.x);
      if (held.hit.act === "volume") act("volume", { part, before: held.before }); else { held.to = part * (v.shown?.duration ?? 0); draw(); } // it jumps there when let go
    } else if (held) { const { to } = held; held = null; if (to !== undefined) seek(to); letGo(); }
  }

  let ended = false;
  function quit() {
    if (ended) return;
    ended = true;
    watcher?.close();
    // The marker stops a player that is only just starting, too. Not in the background: this process ends now.
    try { if (WINDOWS) spawnSync(join(STATE, "bin/showcase.exe"), ["stop", sound.pid ?? "0", CLOSED], { windowsHide: true }); else spawnSync("sh", [MEDIA, "stop", sound.pid ?? "0", CLOSED]); } catch { /* nothing plays */ }
    try { put(`${unkitty(id)}\x1b[?1002l\x1b[?1000l\x1b[?1006l\x1b[?25h\x1b[?1049l`); process.stdin.setRawMode?.(false); } catch { /* the pane is gone */ }
    process.exit();
  }
  for (const signal of ["SIGTERM", "SIGHUP", "SIGINT"]) process.on(signal, quit);
  process.stdin.on("end", quit);
  process.stdout.on("error", quit);

  const { promise: asked, resolve: answered } = Promise.withResolvers<void>();
  function ready() { answered(); }
  let rest = "", late: NodeJS.Timeout | undefined;
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (data: string) => {
    clearTimeout(late);
    const got = read(rest + data);
    rest = got.rest;
    late = setTimeout(() => { rest = ""; }, 200); // a lone Esc, not the start of something
    got.events.forEach(on);
  });
  process.stdin.setRawMode?.(true);
  put("\x1b[?1049h\x1b[?25l\x1b[?1000h\x1b[?1002h\x1b[?1006h\x1b[2J\x1b[16t\x1b_Gi=1,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\\x1b[c");
  await Promise.race([asked, new Promise(done => { setTimeout(done, 1000); })]);
  process.stdout.on("resize", () => { drawn = []; if (picture?.sent) put(unkitty(id)); picture = null; v.blocks = null; put("\x1b[2J\x1b[16t"); draw(); });
  draw();

  const context: { focused_pane_id?: string; focused_pane_cwd?: string } = (() => { try { return JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON ?? ""); } catch { return {}; } })();
  source = context.focused_pane_id ?? null;
  await moveTo(folder ?? context.focused_pane_cwd ?? process.cwd()).catch(fail);
  if (TAB && !folder) setInterval(() => { whereabouts().catch(() => null); }, 2000);
  setInterval(() => { if (!watcher && v.root && !scanning && Date.now() > restUntil) scan(); }, mac || WINDOWS ? 5000 : 2000);
  setInterval(() => { draw(); }, 30000); // the ages
  setInterval(() => {
    if (!v.playing) return;
    v.volume = savedVolume(v.volume); // another pane may have changed it
    if (held?.to === undefined && position() >= (v.shown?.duration ?? 0)) { Object.assign(sound, { from: 0, pid: null }); v.playing = false; settle(); } else draw();
  }, 250);
}

function keyOf(item: Item) { return `${hash(item.path)}-${item.mtime}-${item.size}`; }
function hash(text: string) { let h = 5381; for (const c of text) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0; return h.toString(36); }
