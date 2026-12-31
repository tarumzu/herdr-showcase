// What the pane shows, as rows of text. No input or output here: see showcase.ts.
import { baseName, bytes, clamp, clock, since, stamp, versionShown } from "../herdr-app/src/common.ts";
import type { Item, Kind, Lang, Shown, Volume, Words } from "../herdr-app/src/common.ts";

export type Filter = "all" | Kind;
export type Act = "next" | "prev" | "select" | "play" | "seek" | "mute" | "volume" | "louder" | "quieter" | "back" | "forth" | "page" | "scroll"
  | "open" | "reveal" | "copy" | "hand" | "filter" | "follow" | "blocks" | "quit" | "none";
/** Everything the drawing depends on. */
export type View = {
  lang: Lang; words: Words; mac: boolean;
  all: Item[]; list: Item[]; filter: Filter; follow: boolean; root: string | null;
  status: "loading" | "ready" | "error"; error?: string;
  item: Item | null; shown: Shown | null;
  from: number;   // the first row of the list
  scroll: number; // the first line of a text
  lines: (cols: number) => string[]; // that text
  position: number; playing: boolean; volume: Volume; // of a sound
  blocks: Blocks | null; // a picture, where the terminal can't show one
  message: string | null;
};
/** What a click does between `x0` and `x1`. */
export type Hit = { y: number; x0: number; x1: number; act: Act; id?: Filter; path?: string; by?: number; bar?: boolean };
export type Place = { x: number; y: number; cols: number; rows: number };
export type Frame = { rows: string[]; hits: Hit[]; box?: Place; most?: number };
export type Blocks = string[] & { cols: number };
type At = { x: number; y: number };
export type TerminalEvent = { key: string } | ({ click: true } | { drop: true } | { drag: true } | { wheel: number }) & At
  | { cell: { w: number; h: number } } | { graphics: boolean } | { asked: true };

export const FILTERS: Filter[] = ["all", "image", "sound", "video", "doc", "other"];
const HELP = {
  en: { step: "file", play: "play", seek: "5 s", volume: "volume", mute: "mute", page: "page", version: "version", scroll: "scroll", open: "open", hand: "to agent", copy: "copy path", filter: "filter", follow: "latest", quit: "close", small: "Make this pane larger" },
  ja: { step: "ファイル", play: "再生", seek: "5秒", volume: "音量", mute: "消音", page: "ページ", version: "前の版", scroll: "スクロール", open: "開く", hand: "AI に渡す", copy: "パスをコピー", filter: "絞り込み", follow: "最新", quit: "閉じる", small: "もう少し広げてください" },
};

const style = (on: number, off: number) => (s: string) => s && `\x1b[${on}m${s}\x1b[${off}m`;
export const dim = style(2, 22), bold = style(1, 22), reverse = style(7, 27), accent = style(34, 39);

// ---- text

/** File names and contents may hold escape sequences: nothing of that kind may reach the terminal. */
export const clean = (s: string) => s.normalize("NFC").replace(/\t/g, "    ").replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]/gu, "");
const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1f64f}\u{1f680}-\u{1f6ff}\u{1f900}-\u{1f9ff}\u{20000}-\u{3fffd}]/u;
const alone = (c: string) => /[\p{M}\u200b-\u200d]/u.test(c) ? 0 : /[\u{1f1e6}-\u{1f1ff}]/u.test(c) ? 1 : WIDE.test(c) || /\p{Emoji_Presentation}/u.test(c) ? 2 : 1;
/** The cells of one character as people see it, which may be several: U+FE0F makes an emoji of a sign. */
function cells(c: string) {
  let n = 0, before = 0;
  for (const part of c) { if (part === "\ufe0f" && before === 1) n++; before = alone(part); n += before; }
  return n;
}
const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const characters = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : Array.from(segments.segment(s), p => p.segment);
export const width = (s: string) => { let n = 0; for (const c of characters(s)) n += cells(c); return n; };

/** Cut to at most n cells. */
export function cut(s: string, n: number) {
  if (width(s) <= n) return s;
  let out = "", used = 0;
  for (const c of characters(s)) { if (used + cells(c) > n - 1) break; out += c; used += cells(c); }
  return n > 0 ? `${out}…` : "";
}
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - width(s)));
const centered = (s: string, n: number, paint = (x: string) => x) => { const t = cut(s, n); return " ".repeat(Math.floor((n - width(t)) / 2)) + paint(t); };

/** Lines of at most n cells, broken at a space if there is one near the end. */
export function wrap(text: string, n: number) {
  const out: string[] = [];
  for (const raw of text.split(/\r\n|\r|\n/)) {
    let line = "", used = 0;
    for (const c of characters(clean(raw))) {
      if (used + cells(c) > n) {
        const at = line.lastIndexOf(" ");
        const rest = c !== " " && at > line.length * 0.6 ? line.slice(at + 1) : "";
        out.push(rest ? line.slice(0, at) : line);
        line = rest; used = width(rest);
        if (c === " ") continue;
      }
      line += c; used += cells(c);
    }
    out.push(line);
  }
  return out;
}

// ---- parts

const BARS = " ▁▂▃▄▅▆▇█";
/** Bars as tall as `rows`, in blue up to the playhead. */
export function waveform(peaks: number[], cols: number, rows: number, part: number) {
  const n = Math.min(cols, peaks.length), bars = Array.from({ length: n }, (_, i) =>
    Math.max(...peaks.slice(Math.floor(i * peaks.length / n), Math.max(Math.floor((i + 1) * peaks.length / n), Math.floor(i * peaks.length / n) + 1))));
  const at = Math.round(part * n);
  return Array.from({ length: rows }, (_, y) => {
    const line = bars.map(peak => BARS[clamp(Math.round(Math.max(peak / 100 * rows * 8, 1)) - (rows - 1 - y) * 8, 0, 8)]).join("");
    return accent(line.slice(0, at)) + dim(line.slice(at));
  });
}

/** A bar with a knob, `cols` wide. */
export function slider(cols: number, part: number) {
  const at = Math.round(clamp(part, 0, 1) * (cols - 1));
  return `${accent(`${"━".repeat(at)}●`)}${dim("─".repeat(cols - 1 - at))}`;
}

function header(view: View, W: number, words: Words, hits: Hit[]) {
  const have = new Set<Filter>(view.all.map(i => i.kind));
  let tabs = FILTERS.filter(id => id === "all" || id === view.filter || have.has(id));
  const size = (list: Filter[]) => list.reduce((n, id) => n + width(words[id]) + 2, 0) + width(words.followShort) + 3;
  if (size(tabs) > W) tabs = [view.filter];
  const used = size(tabs), name = W - used > 4 ? cut(clean(view.root ? baseName(view.root) || "/" : "Showcase"), W - used - 2) : "";
  let x = W - used, line = pad(` ${dim(name)}`, 0) + " ".repeat(Math.max(0, x - 1 - width(name)));
  if (x < 1) line = "";
  for (const id of tabs) {
    const label = ` ${words[id]} `, w = width(label);
    line += id === view.filter ? reverse(label) : label;
    hits.push({ y: 0, x0: x, x1: x + w, act: "filter", id });
    x += w;
  }
  const label = ` ${words.followShort} `;
  hits.push({ y: 0, x0: x + 1, x1: x + 1 + width(label), act: "follow" });
  return `${line}${dim("│")}${view.follow ? reverse(label) : label}`;
}

function preview(view: View, W: number, P: number, words: Words, hits: Hit[], top: number): { lines: string[]; box?: Place; most?: number } {
  const { item, shown } = view, blank = (n: number): string[] => Array(Math.max(0, n)).fill("");
  const middle = (lines: string[]) => { const above = Math.max(0, Math.floor((P - lines.length) / 2)); return [...blank(above), ...lines, ...blank(P - above - lines.length)].slice(0, P); };
  const note = (title: string, hint?: string) => middle([centered(title, W), ...(hint ? wrap(hint, W - 4).map(l => centered(l, W, dim)) : [])]);
  if (!item) {
    if (view.status === "loading") return { lines: note(words.looking) };
    return { lines: view.status === "error" ? note(words.unreadable, clean(view.error ?? "")) : note(words.none, words.noneHint) };
  }
  if (!shown || shown.status === "loading") return { lines: note(words.loading) };
  if (shown.status === "error" && !versionShown(shown)) return { lines: note(words.broken, shown.needs ? words.needs(shown.needs) : words.brokenHint) };
  if (item.kind === "sound") {
    const { peaks = [], duration = 0 } = shown, cols = Math.min(W - 4, 72, peaks.length), air = P >= 6 ? 1 : 0, rows = clamp(P - 2 - air, 1, 8), x = Math.floor((W - cols) / 2);
    const part = duration ? view.position / duration : 0;
    const wave = waveform(peaks, cols, rows, part).map(l => " ".repeat(x) + l);
    const { level, muted } = view.volume, at = muted ? 0 : level / 100;
    // What is before, on and after each bar; both start in the same column, and keep it whatever the time and the volume are.
    const end = clock(duration);
    const bars: [left: string, part: number, right: string, press: Act, slide: Act][] = [[`${view.playing ? "⏸" : "▶"}  ${clock(view.position).padStart(end.length)}`, part, end, "play", "seek"], [words.volume, at, muted ? words.muted : `${level}%`, "mute", "volume"]];
    const before = Math.max(...bars.map(b => width(b[0]))), after = Math.max(width(end), width("100%"), width(words.muted)), long = Math.max(3, cols - before - after - 4);
    const controls = bars.map(([left, to, right]) => `${" ".repeat(x)}${pad(left, before)}  ${slider(long, to)}  ${dim(right)}`);
    const above = Math.floor((P - rows - air - 2) / 2), first = top + above;
    const lines = [...blank(above), ...wave, ...blank(air), ...controls, ...blank(P - above - rows - air - 2)];
    for (let y = 0; y < rows; y++) hits.push({ y: first + y, x0: x, x1: x + cols, act: "seek" });
    bars.forEach(([,,, press, slide], i) => {
      const y = first + rows + air + i, start = x + before + 2;
      hits.push({ y, x0: 0, x1: start - 1, act: press }, { y, x0: start, x1: start + long, act: slide, bar: true });
    });
    return { lines };
  }
  if (shown.text !== undefined) {
    const all = view.lines(W - 2), room = shown.cut ? P - 1 : P;
    const from = clamp(view.scroll, 0, Math.max(0, all.length - room));
    return { lines: [...all.slice(from, from + room).map(l => ` ${l}`), ...blank(room - all.length), ...(shown.cut ? [centered(words.cut, W, dim)] : [])].slice(0, P), most: Math.max(0, all.length - room) };
  }
  if (!shown.file) return { lines: middle([centered(clean(baseName(item.path)), W, bold), centered(`${bytes(item.size)} · ${stamp(item.mtime)}`, W, dim)]) };
  // A picture is laid over these rows, unless it is drawn with blocks.
  const { before, at = 0 } = shown, version = versionShown(shown);
  const under = item.kind === "video" ? `▶  ${words.open}` : (shown.pages ?? 0) > 1 ? `‹  ${shown.page} / ${shown.pages}  ›`
    : before?.length ? `‹  ${words.version} ${at + 1} / ${before.length + 1}${version ? ` · ${since(version.mtime, words)}` : ""}  ›` : null;
  const rows = under ? P - 1 : P, art: string[] & { cols?: number } = view.blocks ?? [];
  const above = Math.floor((rows - art.length) / 2), left = " ".repeat(Math.max(0, Math.floor((W - (art.cols ?? 0)) / 2)));
  const lines = [...blank(above), ...art.map(l => left + l), ...blank(rows - above - art.length)].slice(0, rows);
  if (item.kind === "video") for (let y = 0; y < P; y++) hits.push({ y: top + y, x0: 0, x1: W, act: "open" });
  else if (under) { hits.push({ y: top + rows, x0: 0, x1: Math.floor(W / 2), act: "page", by: -1 }, { y: top + rows, x0: Math.floor(W / 2), x1: W, act: "page", by: 1 }); }
  return { lines: under ? [...lines, centered(under, W)] : lines, box: { x: 0, y: top, cols: W, rows } };
}

function help(view: View, W: number) {
  const h = HELP[view.lang], { item, shown, words } = view, keys: [key: string, what: string][] = [["↑↓", h.step]];
  if (item?.kind === "sound") keys.push(["space", h.play], ["←→", h.seek], ["-+", h.volume], ["m", h.mute]);
  else if ((shown?.pages ?? 0) > 1) keys.push(["←→", h.page]);
  else if (shown?.before?.length) keys.push(["←→", h.version]);
  else if (shown?.text !== undefined) keys.push(["PgUp PgDn", h.scroll]);
  if (item) keys.push(["a", h.hand], ["o", h.open], ["r", view.mac ? "Finder" : words.folder.toLowerCase()], ["c", h.copy]);
  keys.push(["f", h.filter], ["l", h.follow], ["q", h.quit]);
  if (view.message) return ` ${cut(clean(view.message), W - 1)}`;
  let line = "", used = 0;
  for (const [key, what] of keys) {
    const gap = line ? "  " : " ", w = width(`${gap}${key} ${what}`);
    if (used + w > W) break;
    line += `${gap}${key} ${dim(what)}`; used += w;
  }
  return line;
}

/**
 * The whole pane: `rows`, one per line of the terminal; `box`, where a picture goes; `hits`, what a
 * click does; `most`, how far the text scrolls.
 */
export function frame(view: View, W: number, H: number): Frame {
  const { words, item, shown, list } = view, hits: Hit[] = [];
  if (W < 24 || H < 9) return { rows: [centered(HELP[view.lang].small, W), ...Array(Math.max(0, H - 1)).fill("")], hits };
  const L = list.length && H >= 14 ? clamp(list.length, 1, Math.max(1, Math.round((H - 7) * 0.36))) : 0;
  const rule = dim("─".repeat(W)), P = H - 3 - (item ? 3 : 0) - (L ? L + 1 : 0);
  const rows = [header(view, W, words, hits), rule], { lines, box, most } = preview(view, W, P, words, hits, 2);
  rows.push(...lines);
  if (item) {
    const size = shown?.w && (item.kind === "image" || item.kind === "video") ? (shown.own ?? [shown.w, shown.h]).join("×") : null;
    const { size: length, mtime } = versionShown(shown) ?? item;
    const facts = [size, shown?.firstOnly ? words.firstOnly : null, shown?.duration ? clock(shown.duration) : null, bytes(length), since(mtime, words)];
    rows.push(rule, ` ${bold(cut(clean(baseName(item.path)), W - 2))}`, ` ${dim(cut(facts.filter(Boolean).join(" · "), W - 2))}`);
  }
  if (L) {
    rows.push(rule);
    const at = item ? list.indexOf(item) : -1, from = clamp(view.from, Math.max(0, at - L + 1), Math.min(Math.max(at, 0), list.length - L));
    view.from = from;
    for (const i of list.slice(from, from + L)) {
      const age = since(i.mtime, words), room = W - width(age) - 4, name = cut(clean(baseName(i.path)), room);
      const folder = view.root && i.path.startsWith(`${view.root}/`) ? i.path.slice(view.root.length + 1) : i.path;
      const left = room - width(name) - 2, under = folder.includes("/") && left > 5 ? cut(clean(folder.slice(0, folder.lastIndexOf("/"))), left) : "";
      const gap = " ".repeat(Math.max(1, W - 2 - width(name) - (under ? width(under) + 2 : 0) - width(age)));
      hits.push({ y: rows.length, x0: 0, x1: W, act: "select", path: i.path });
      rows.push(i === item ? reverse(` ${name}${under && `  ${under}`}${gap}${age} `) : ` ${name}${under && `  ${dim(under)}`}${gap}${dim(age)} `);
    }
  }
  rows.push(help(view, W));
  return { rows, box, hits, most };
}

// ---- pictures

/** For terminals with the Kitty graphics protocol, which Herdr passes on. */
export function kitty(png: Buffer, id: number, size: string) {
  const data = png.toString("base64"), step = 4096;
  let out = "";
  for (let i = 0; i < data.length; i += step)
    out += `\x1b_G${i ? "" : `a=T,f=100,t=d,i=${id},p=1,${size}C=1,q=2,`}m=${i + step < data.length ? 1 : 0};${data.slice(i, i + step)}\x1b\\`;
  return out;
}
/** The same picture in the same place, without sending it again. */
export const rekitty = (id: number, size: string) => `\x1b_Ga=p,i=${id},p=1,${size}C=1,q=2\x1b\\`;
export const unkitty = (id: number) => `\x1b_Ga=d,d=I,i=${id},q=2\x1b\\`;

/** For the others: two pixels per cell, from an uncompressed BMP. */
export function blocks(bmp: Buffer): Blocks {
  const start = bmp.readUInt32LE(10), w = bmp.readInt32LE(18), high = bmp.readInt32LE(22), h = Math.abs(high), step = bmp.readUInt16LE(28) / 8;
  if (bmp.toString("latin1", 0, 2) !== "BM" || step < 3) throw new Error("not a picture this can read");
  const line = Math.ceil(w * step / 4) * 4;
  const rgb = (x: number, y: number) => { const p = start + (high > 0 ? h - 1 - y : y) * line + x * step; return `${bmp[p + 2]};${bmp[p + 1]};${bmp[p]}`; };
  const out: string[] = [];
  for (let y = 0; y < h; y += 2) {
    let row = "";
    for (let x = 0; x < w; x++) row += `\x1b[38;2;${rgb(x, y)}${y + 1 < h ? `;48;2;${rgb(x, y + 1)}` : ";49"}m▀`;
    out.push(`${row}\x1b[0m`);
  }
  return Object.assign(out, { cols: w });
}

// ---- keys, clicks and answers

const KEYS: Record<string, string> = { "\x1b[A": "up", "\x1b[B": "down", "\x1b[C": "right", "\x1b[D": "left", "\x1bOA": "up", "\x1bOB": "down", "\x1bOC": "right", "\x1bOD": "left", "\x1b[5~": "pageup", "\x1b[6~": "pagedown", " ": "space", "\r": "enter", "\t": "tab", "\x03": "q" };
/** Splits what the terminal sent into events; `rest` is the start of one that is still arriving. */
export function read(data: string) {
  const events: TerminalEvent[] = [];
  while (data) {
    let m: RegExpExecArray | null;
    if ((m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(data))) {
      const b = Number(m[1]) & ~28, at = { x: Number(m[2]) - 1, y: Number(m[3]) - 1 }; // without Shift, Alt and Ctrl
      if (b === 64 || b === 65) events.push({ wheel: b === 64 ? -1 : 1, ...at });
      else if (b === 0) events.push(m[4] === "M" ? { click: true, ...at } : { drop: true, ...at });
      else if (b === 32) events.push({ drag: true, ...at });
    } else if ((m = /^\x1b\[6;(\d+);(\d+)t/.exec(data))) events.push({ cell: { w: Number(m[2]), h: Number(m[1]) } });
    else if ((m = /^\x1b_G([^\x1b]*)\x1b\\/.exec(data))) events.push({ graphics: /;OK$/.test(m[1]!) });
    else if ((m = /^\x1b\[\?[\d;]*c/.exec(data))) events.push({ asked: true });
    else if ((m = /^\x1b(\[[\d;?<]*[ -/]*[@-~]|O[A-Z])/.exec(data))) { const key = KEYS[m[0]]; if (key) events.push({ key }); }
    else if (/^\x1b(\[[\d;?<]*|O|_[^\x1b]*\x1b?)$/.test(data)) break;
    const used = m ? m[0] : String.fromCodePoint(data.codePointAt(0)!);
    if (!m && (KEYS[used] || used >= "!")) events.push({ key: KEYS[used] ?? used });
    data = data.slice(used.length);
  }
  return { events, rest: data };
}
