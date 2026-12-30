// Showcase in Herdr's TUI.
//   node showcase.js open            opens the pane beside the focused one, or goes to it
//   node showcase.js view [folder]   what runs in that pane
import { execFile, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, watch, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HTML, KINDS, MARKDOWN, SKIPPED, SVG, WORDS, clamp, copied, drawnAs, kindOf, missingFrom, opens, slashes, volumeAt, volumeFrom, volumeStep, volumeText, windowsMedia } from "../herdr-app/mods/showcase/common.js";
import { FILTERS, blocks, bold, dim, frame, kitty, read, rekitty, unkitty, wrap } from "./draw.js";

const WINDOWS = process.platform === "win32", join = WINDOWS ? (...parts) => slashes(path.join(...parts)) : path.join;
const MOD = join(path.dirname(fileURLToPath(import.meta.url)), "../herdr-app/mods/showcase"), MEDIA = join(MOD, "media.sh");
const STATE = process.env.HERDR_PLUGIN_STATE_DIR || join(homedir(), ".local/state/herdr/plugins/tarumzu.showcase");
const CACHE = join(STATE, "cache"), CLOSED = join(CACHE, `closed-${process.pid}`);
const HERDR = process.env.HERDR_BIN_PATH || "herdr", TAB = process.env.HERDR_TAB_ID, ME = process.env.HERDR_PANE_ID;
const PLAYER_START = 250; // ms from asking for a player until it is heard
const VOLUME = join(STATE, "volume"); // the players look at it while they play
const paneFile = join(STATE, "panes", (TAB ?? "none").replace(/[^\w-]/g, "_"));

const run = (command, args) => new Promise((done, fail) => {
  execFile(command, args.map(String), { timeout: 60000, maxBuffer: 1 << 26 }, (error, out) => error ? fail(error) : done(out));
});
const onWindows = WINDOWS && windowsMedia(MOD, join(STATE, "bin"), (program, args, timeout) => new Promise((done, fail) => {
  execFile(program, args, { timeout, maxBuffer: 1 << 26, windowsHide: true }, (error, stdout, stderr) => error && typeof error.code !== "number" ? fail(error) : done({ code: error?.code ?? 0, stdout, stderr }));
}));
async function media(...args) {
  if (!onWindows) return run("sh", [MEDIA, ...args]);
  const r = await onWindows(args.map(String));
  if (r.code) throw new Error(r.stderr.trim() || "failed");
  return r.stdout;
}
const savedVolume = now => { try { return volumeFrom(readFileSync(VOLUME, "utf8"), now); } catch { return now ?? volumeFrom(""); } };
const panes = async () => JSON.parse(await run(HERDR, ["pane", "list"])).result.panes;

if (process.argv[2] === "open") await open(); else await view(process.argv[3]);

async function open() {
  const mine = (() => { try { return readFileSync(paneFile, "utf8"); } catch { return null; } })();
  if (mine && (await panes()).some(p => p.pane_id === mine && p.tab_id === TAB)) await run(HERDR, ["plugin", "pane", "focus", mine]);
  else await run(HERDR, ["plugin", "pane", "open", "--plugin", process.env.HERDR_PLUGIN_ID, "--entrypoint", WINDOWS ? "view-windows" : "view", "--target-pane", ME, "--direction", "right", "--no-focus"]);
}

async function view(folder) {
  const put = s => process.stdout.write(s);
  const lang = await media("language").then(out => out.trim() === "ja", () => false) ? "ja" : "en", words = WORDS[lang], mac = process.platform === "darwin";
  const v = { lang, words, mac, all: [], list: [], filter: "all", follow: true, status: "loading", root: null, item: null, shown: null, from: 0, scroll: 0, position: 0, playing: false, volume: savedVolume(), message: null, blocks: null };
  const sound = { from: 0, startedAt: 0, pid: null, turn: 0 };
  const style = join(STATE, "pictures"); // "blocks" if chosen with b
  let cell = null, graphics = null, coarse = (() => { try { return readFileSync(style, "utf8") === "blocks"; } catch { return false; } })();
  let drawn = [], last = { hits: [] }, mode = "deep", watcher = null, source = null, held = null, waiting = false, scanning = false, again = false, restUntil = 0, queued = false, quiet = null;
  let picture = null; // what is on the screen: its key, and whether it was sent to the terminal
  const id = 1 + process.pid % 1000000;

  mkdirSync(path.dirname(paneFile), { recursive: true });
  if (ME) writeFileSync(paneFile, ME);
  await media("sweep", CACHE).catch(() => null);

  // ---- drawing

  const wrapped = new Map(); // text as lines, by width
  v.lines = cols => {
    const { shown, item } = v, key = `${shown.key} ${cols}`;
    if (!wrapped.has(key)) {
      wrapped.clear();
      wrapped.set(key, wrap(shown.text, cols).map(l => MARKDOWN.test(item.path) ? /^#{1,6} /.test(l) ? bold(l) : /^(```|---+$|> )/.test(l) ? dim(l) : l : l));
    }
    return wrapped.get(key);
  };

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
    const want = last.box && v.shown?.file ? `${v.shown.key} ${v.shown.page ?? ""} ${last.box.cols}x${last.box.rows}${coarse ? " blocks" : ""}` : null;
    if (picture && picture.key !== want) { if (picture.sent) out += unkitty(id); picture = null; if (v.blocks) { v.blocks = null; last = frame(v, W, H); } }
    last.rows.forEach((row, y) => { if (row !== drawn[y]) out += `\x1b[${y + 1};1H\x1b[K${row}\x1b[0m`; });
    drawn = last.rows;
    if (out) put(`\x1b[?2026h${out}\x1b[?2026l`);
    if (want && !picture) { picture = { key: want }; place(want, last.box).catch(() => null); }
  }

  /** Makes the picture as large as fits, but not larger than it is, and lays it over the preview. */
  async function place(key, box) {
    const { shown } = v, c = cell ?? { w: 10, h: 20 }, small = coarse || graphics === false;
    const px = small ? { w: box.cols, h: box.rows * 2 } : { w: (box.cols - 2) * c.w, h: box.rows * c.h };
    const scale = Math.min(1, px.w / shown.w, px.h / shown.h), w = Math.max(1, Math.round(shown.w * scale)), h = Math.max(1, Math.round(shown.h * scale));
    const file = `${shown.file}.${w}x${h}`;
    if (small) {
      await media("bitmap", shown.file, `${file}.bmp`, w, h);
      if (picture?.key !== key) return;
      v.blocks = blocks(readFileSync(`${file}.bmp`));
      return draw();
    }
    await media("thumb", shown.file, `${file}.png`, Math.max(w, h));
    if (picture?.key !== key) return; // something else was chosen meanwhile
    const cols = Math.ceil(w / c.w), rows = Math.ceil(h / c.h);
    picture.sent = true;
    // Without the size of a cell it can't be exact, so the terminal is told how many to fill.
    const at = `\x1b[${box.y + 1 + Math.floor((box.rows - rows) / 2)};${box.x + 1 + Math.floor((box.cols - cols) / 2)}H`, size = cell ? "" : `c=${cols},r=${rows},`;
    put(at + kitty(readFileSync(`${file}.png`), id, size));
    // On Linux kitty often leaves the place empty until something else is drawn, so it is put there again.
    for (const ms of [150, 800]) setTimeout(() => { if (picture?.key === key) put(at + rekitty(id, size)); }, ms);
  }

  function say(message) {
    v.message = message;
    clearTimeout(quiet);
    quiet = setTimeout(() => { v.message = null; draw(); }, 2500);
    draw();
  }

  // ---- files

  function fail(error) {
    Object.assign(v, { status: "error", all: [], error: String(error?.stderr || error?.message || error).trim() });
    settle();
  }

  async function scan() {
    if (scanning) { again = true; return; }
    scanning = true;
    const start = Date.now();
    try {
      do {
        again = false;
        const root = v.root, out = await media("scan", root, mode, CACHE, ...KINDS.map(k => k.types.replaceAll(" ", ",")));
        if (root !== v.root) { again = true; continue; }
        v.all = out.split("\n").filter(Boolean).map(line => {
          const [mtime, size, ...rest] = line.split("\t"), file = rest.join("\t");
          return { path: file, mtime: Number(mtime), size: Number(size), kind: kindOf(file) };
        });
        v.status = "ready";
        settle();
      } while (again);
    } catch (error) { fail(error); } finally {
      scanning = false;
      restUntil = Date.now() + 3 * (Date.now() - start); // a big project isn't searched all the time
    }
  }

  /** Of a folder that is moved in or out only its own name is reported, not the files in it. */
  function matters(root, name) {
    const at = join(root, name);
    if (SKIPPED.test(at)) return false;
    if (kindOf(name) || v.all.some(i => i.path.startsWith(`${at}/`))) return true;
    try { return statSync(at).isDirectory(); } catch { return false; }
  }

  async function moveTo(dir) {
    const [root, how] = (await media("root", dir)).trim().split("\n");
    if (root === v.root) return;
    Object.assign(v, { root, status: "loading", all: [], follow: true, filter: "all", from: 0 });
    mode = how;
    settle();
    watcher?.close();
    watcher = null;
    // Before the scan, or a file made in between is missed. A home folder or a disk is only looked at now and then.
    // Node.js would look at every file there is to watch a folder on Linux, node_modules too.
    if (mode === "deep" && (mac || WINDOWS)) try {
      let due = null;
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
    const now = v.item && v.list.find(i => i.path === v.item.path);
    // A new file never cuts off a sound that is playing, or takes a bar away from the pointer: then it waits.
    waiting = Boolean(held) && !v.playing;
    if (now && (v.playing || held)) show(now); else show(v.follow || !now ? v.list[0] ?? null : now);
  }

  function show(item) {
    v.item = item;
    const key = item && `${hash(item.path)}-${item.mtime}-${item.size}`;
    if (v.shown?.key !== key) {
      stop();
      sound.from = 0;
      held = null;
      v.scroll = 0;
      const shown = v.shown = item && { key, status: "loading" };
      if (item) load(item, key).then(got => Object.assign(shown, got, { status: "ready" }), error => { Object.assign(shown, { status: "error", needs: missingFrom(error) }); }).then(draw);
    }
    draw();
  }

  async function load(item, key) {
    const out = join(CACHE, key);
    const look = async limit => { const [w, h, duration, ownW, ownH] = (await media("look", item.path, `${out}.png`, 1600, limit ?? 30)).trim().split(" ").map(Number); return { file: `${out}.png`, w, h, duration, own: ownW ? [ownW, ownH] : null }; };
    const text = async () => { const got = await media("text", item.path), at = got.indexOf("\n"); return { text: got.slice(at + 1).trimEnd(), cut: got.slice(0, at) === "cut" }; };
    if (item.kind === "image") {
      if (SVG.test(item.path) && !WINDOWS) return look();
      if (SVG.test(item.path)) return text(); // nothing on Windows draws it here
      const [, file, w, h] = (await media("full", item.path, out)).trim().match(/^(.*) (\d+) (\d+)$/);
      return { file: join(CACHE, file), w: Number(w), h: Number(h) };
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

  async function page(item, key, n) {
    const file = join(CACHE, `${key}.p${n}.png`), [w, h, at, pages] = (await media("page", item.path, file, n)).trim().split(" ").map(Number);
    return { file, w, h, page: at, pages };
  }

  async function turn(by) {
    const { shown, item } = v, n = clamp((shown.want ?? shown.page) + by, 1, shown.pages);
    if (n === (shown.want ?? shown.page)) return;
    shown.want = n;
    const next = await page(item, shown.key, n).catch(() => null);
    if (next && shown.want === n) { Object.assign(shown, next); draw(); }
  }

  function step(by) {
    if (!v.list.length) return;
    v.follow = false;
    show(v.list[clamp(v.list.indexOf(v.item) + by, 0, v.list.length - 1)]);
  }

  // ---- sound

  function position() {
    const end = v.shown?.duration ?? 0;
    return clamp(v.playing ? sound.from + Math.max(0, Date.now() - sound.startedAt) / 1000 : sound.from, 0, end);
  }

  async function play(from = position()) {
    if (v.item?.kind !== "sound" || v.shown?.status !== "ready") return;
    stop();
    const now = ++sound.turn;
    if (from >= v.shown.duration - 0.05) from = 0;
    Object.assign(sound, { from, startedAt: Date.now() + PLAYER_START });
    v.playing = true;
    v.volume = savedVolume(v.volume);
    draw();
    try {
      const pid = (await media("play", v.shown.play, from, CLOSED, VOLUME)).trim();
      if (sound.turn === now) sound.pid = pid; else await media("stop", pid); // stopped or moved meanwhile
    } catch (error) { if (sound.turn === now) v.playing = false; say(missingFrom(error) ? words.needs(missingFrom(error)) : words.cantPlay); }
  }

  function stop() {
    sound.from = position();
    v.playing = false;
    sound.turn++;
    if (sound.pid) media("stop", sound.pid).catch(() => null);
    sound.pid = null;
  }

  function seek(to) {
    to = clamp(to, 0, v.shown?.duration ?? 0);
    if (v.playing && to < v.shown.duration - 0.05) { play(to); return; } // from the end it would start over
    if (v.playing) stop();
    sound.from = to;
    draw();
  }

  function setVolume(to) {
    v.volume = to;
    try { writeFileSync(VOLUME, `${volumeText(to)}\n`); } catch (error) { say(String(error.message)); }
  }

  // ---- input

  const external = (what, file) => media(what, file).catch(error => say(missingFrom(error) ? words.needs(missingFrom(error)) : words.cantOpen));
  // Without a program for it, the terminal is asked.
  const copy = file => media("copy", file).catch(() => put(`\x1b]52;c;${Buffer.from(file).toString("base64")}\x07`)).then(() => say(words.copied));
  function act(what, more = {}) {
    const { item, shown } = v, isSound = item?.kind === "sound";
    if (["mute", "louder", "quieter"].includes(what)) v.volume = savedVolume(v.volume); // another pane may have changed it
    if (what === "next") step(1);
    else if (what === "prev") step(-1);
    else if (what === "select") { v.follow = false; show(v.list.find(i => i.path === more.path) ?? v.item); }
    else if (what === "play" && isSound) { if (v.playing) stop(); else play(); }
    else if (what === "seek" && isSound) seek(more.part * shown.duration);
    else if (what === "mute" && isSound) setVolume({ ...v.volume, muted: !v.volume.muted });
    else if (what === "volume" && isSound) setVolume(volumeAt(more.part * 100, more.before));
    else if ((what === "louder" || what === "quieter") && isSound) setVolume(volumeStep(v.volume, what === "louder" ? 10 : -10));
    else if (what === "back" || what === "forth") { const by = what === "back" ? -1 : 1; if (isSound) seek(position() + by * 5); else if (shown?.pages > 1) turn(by); }
    else if (what === "page") turn(more.by);
    else if (what === "scroll") v.scroll += more.by;
    else if (what === "open" && item) external(opens(item.path) ? "open" : "reveal", item.path);
    else if (what === "reveal" && item) external("reveal", item.path);
    else if (what === "copy" && item) copy(item.path);
    else if (what === "filter") {
      const have = FILTERS.filter(f => f === "all" || v.all.some(i => i.kind === f));
      v.filter = more.id ?? have[(have.indexOf(v.filter) + 1) % have.length];
      v.from = 0;
      settle();
    } else if (what === "follow") { v.follow = !v.follow; settle(); }
    else if (what === "blocks") { coarse = !coarse; writeFileSync(style, coarse ? "blocks" : "pictures"); }
    else if (what === "quit") quit();
    draw();
  }

  const half = () => Math.max(1, Math.floor((last.box?.rows ?? (process.stdout.rows || 24) / 2) / 2));
  const KEYS = { down: "next", j: "next", up: "prev", k: "prev", left: "back", h: "back", right: "forth", o: "open", enter: "open", r: "reveal", c: "copy", y: "copy", f: "filter", tab: "filter", l: "follow", b: "blocks", m: "mute", "+": "louder", "=": "louder", "-": "quieter", q: "quit" };
  // On a bar its first and last cell are its ends. The bars of a waveform have a width.
  const partOf = (hit, x) => clamp(hit.bar ? (x - hit.x0) / (hit.x1 - hit.x0 - 1) : (x - hit.x0 + 0.5) / (hit.x1 - hit.x0), 0, 1);
  function letGo() {
    held = null;
    if (waiting) settle();
  }

  function on(e) {
    if (e.key && held) letGo(); // the terminal didn't say so
    if (e.cell) { if (e.cell.w > 0 && e.cell.h > 0) cell = e.cell; } else if (e.graphics !== undefined) graphics = e.graphics;
    else if (e.asked) { graphics ??= false; ready(); } // it answers this last, so it doesn't know the others
    else if (e.wheel) { if (v.shown?.text !== undefined && e.y < 2 + (v.lines ? (process.stdout.rows || 24) * 0.6 : 0)) act("scroll", { by: e.wheel * 3 }); else act(e.wheel > 0 ? "next" : "prev"); }
    else if (e.click) { const hit = last.hits.find(h => h.y === e.y && e.x >= h.x0 && e.x < h.x1); held = hit && (hit.act === "seek" || hit.act === "volume") ? { hit, x: e.x, before: savedVolume(v.volume).level } : null; if (hit) act(hit.act, { ...hit, ...held, part: partOf(hit, e.x) }); }
    else if (e.drag && held && e.x !== held.x) {
      held.x = e.x;
      const part = partOf(held.hit, e.x);
      if (held.hit.act === "volume") act("volume", { part, before: held.before }); else { held.to = part * (v.shown?.duration ?? 0); draw(); } // it jumps there when let go
    } else if (e.drop && held) { const { to } = held; held = null; if (to !== undefined) seek(to); letGo(); }
    else if (e.key === "space") act(v.item?.kind === "sound" ? "play" : v.item?.kind === "video" ? "open" : "none");
    else if (e.key === "pagedown" || e.key === "pageup") act("scroll", { by: e.key === "pageup" ? -half() : half() });
    else if (Object.hasOwn(KEYS, e.key)) act(KEYS[e.key]);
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

  let answered = () => null;
  const asked = new Promise(done => { answered = done; });
  function ready() { answered(); }
  let rest = "", late = null;
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", data => {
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

  const context = (() => { try { return JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON); } catch { return {}; } })();
  source = context.focused_pane_id ?? null;
  await moveTo(folder ?? context.focused_pane_cwd ?? process.cwd()).catch(fail);
  if (TAB && !folder) setInterval(() => { whereabouts().catch(() => null); }, 2000);
  setInterval(() => { if (!watcher && v.root && !scanning && Date.now() > restUntil) scan(); }, mac || WINDOWS ? 5000 : 2000);
  setInterval(() => { draw(); }, 30000); // the ages
  setInterval(() => {
    if (!v.playing) return;
    v.volume = savedVolume(v.volume); // another pane may have changed it
    if (held?.to === undefined && position() >= v.shown.duration) { Object.assign(sound, { from: 0, pid: null }); v.playing = false; settle(); } else draw();
  }, 250);
}

function hash(text) { let h = 5381; for (const c of text) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); }
