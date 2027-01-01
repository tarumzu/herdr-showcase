// A stand-in for Herdr's app: it runs the mod's view in Node.js and keeps what the view drew, to be read and clicked.
// The view and its programs are the real ones. Only what would be heard or would open other apps is noted, not done.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, rmSync, symlinkSync, utimesSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { afterEach } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { MOD, REPO, WINDOWS, env, folder, madeForWindows, until, write } from "./helpers.ts";

// ---- gpui-kit and gpui-base: every method of an element is accepted, and noted

type Call = (...args: never[]) => unknown;
type Event = Record<string, unknown>;
type Handler = (e: Event, cx: Context) => void;
type Styled = Record<string, (...args: unknown[]) => Styled>; // an element as the view builds it

/** An element as a test reads it. */
export class El {
  tag: string; source: string; kids: (El | string)[] = []; calls: Record<string, unknown[]> = {}; on: Record<string, Handler> = {};
  constructor(tag: string, source = "") { this.tag = tag; this.source = source; }
  get id() { return String(this.calls.id?.[0] ?? ""); }
  /** All of the text in it, in the order it is drawn. */
  get text(): string { return this.kids.map(kid => typeof kid === "string" ? kid : kid.text).filter(Boolean).join(" "); }
  /** This one and everything in it. */
  all(): El[] { return [this, ...this.kids.flatMap(kid => typeof kid === "string" ? [] : kid.all())]; }
  get pictures() { return this.all().filter(e => e.tag === "image").map(e => e.source); }
}
const built = new WeakMap<object, El>();
const read = (kid: unknown) => typeof kid === "string" ? kid : built.get(kid as object)!;
const element = (tag: string, source?: string, text?: string): Styled => {
  const el = new El(tag, source);
  if (text) el.kids.push(text);
  const styled: Styled = new Proxy({}, {
    get(_, name: string) {
      return (...args: unknown[]) => {
        if (name === "when") { if (args[0]) (args[1] as Call)(styled as never); }
        else if (name === "child") el.kids.push(read(args[0]));
        else if (name === "children") el.kids.push(...(args[0] as unknown[]).map(read));
        else if (name.startsWith("on_")) el.on[name] = args.at(-1) as Handler; // after the button, if it is for one
        else el.calls[name] = args;
        return styled;
      };
    },
  });
  built.set(styled, el);
  return styled;
};
export class View {}
export const div = () => element("div"), v_flex = div, h_flex = div;
export const image = (file: string) => element("image", file), svg = (file: string) => element("svg", file);
export const TextView = { markdown: (_id: string, text: string) => element("text", "", text) };
const slider = { new: () => element("slider") };
export const Slider = slider, SliderTrack = slider, SliderIndicator = slider, SliderThumb = slider;
export class SliderState {
  at: number; step: number; heard: Record<string, (value: number, cx: Context) => void> = {};
  constructor({ value = 0, step }: { value?: number; step: number }) { this.at = value; this.step = step; }
  static new(given: { value?: number; step: number }) { return new SliderState(given); }
  value() { return this.at; }
  step_value() { return this.step; }
  set_value(to: number) { this.at = to; }
  on(event: string, handler: (value: number, cx: Context) => void) { this.heard[event] = handler; }
}
export class ScrollHandle {
  at = 0;
  static new() { return new ScrollHandle(); }
  scroll_to_item(at: number) { this.at = at; }
}

// ---- herdr: what the window has open, which a test can change

export type Pane = { pane: string; tab: string; terminal: string | null; cwd: string | null; mod: string | null; status: string | null; program: { agent: string | null } };
type Ran = { code: number; stdout: string; stderr: string };
type Held = { command: string; about: string; go: () => void };
const never = () => new Promise<never>(() => {});

let app: App; // the one that is open; a view of an earlier one gets no more answers
export const home = () => app.dir, appHome = () => app.home;
export const checking = () => false, props = () => app.props, settings = () => ({});
export const panes = () => app.panes, spaces = () => [{ active: true, machine: app.machine, folder: app.project }];
export const focused = () => { const pane = app.panes.find(p => p.pane === app.focus)!; return { ...pane, shown: null }; };
export const window = () => ({ platform: WINDOWS ? "windows" : process.platform === "darwin" ? "macos" : "linux", visible: true });
export const theme = () => new Proxy({}, { get: (_, name) => `#${String(name)}` });
export const run = (name: string, args?: { pane?: string }) => {
  if (name === "pane.focus") {
    if (!app.panes.some(p => p.pane === args!.pane)) throw new Error("no such pane");
    app.focus = args!.pane!;
  }
  else if (name === "terminal.paste") app.pasted.push([app.focus, app.clipboard]);
  else throw new Error(`no such command: ${name}`);
};
export const notify = ({ body }: { body: string }) => { app.notes.push(body); };
export const closeOverlay = (id: string) => { app.notes.push(`closed ${id}`); };
export const nextCommand = () => app.closed ? never() : new Promise<string>(next => { app.command = next; });
/** What changes in a folder that was watched before waits for the next call. */
export function watchFolder(path: string) {
  const { watched } = app, early = watched.get(path)?.early ?? [];
  let tell: (paths: string[]) => void = () => {};
  const paths = app.closed ? never() : new Promise<string[]>(done => { tell = done; });
  watched.set(path, { early: [], tell: early.length ? null : tell });
  if (early.length) tell(early);
  return Object.assign(paths, { cancel: () => { if (watched.get(path)?.tell === tell) watched.get(path)!.tell = null; tell([]); } });
}
export async function exec(program: string, args: string[], { timeout }: { timeout: number }) {
  const from = app, ran = from.closed ? null : await from.exec(program, args, timeout);
  return !ran || from.closed ? never() : ran; // what a closed view still does isn't for the next one
}

interface Context {
  focus_handle(): { focus(): void };
  notify(): void;
  spawn(body: (cx: Context) => unknown): void;
  sleep(ms: number): Promise<void>;
  stop_propagation(): void;
  read_from_clipboard(): string | undefined;
  write_to_clipboard(text: string): void;
  timer: { every(ms: number, handler: (cx: Context) => void): void };
}
const made = WINDOWS ? madeForWindows() : null;
const HEARD = new Set(["play", "stop", "hush", "open", "reveal"]);

registerHooks({
  resolve: (name, context, next) => /^(gpui-kit|gpui-base|herdr)$/.test(name) ? { url: import.meta.url, shortCircuit: true } : next(name, context),
});

type Showing = View & { init(props: undefined, cx: Context): void; close(): Promise<void>; render(cx: Context): Styled; key(e: Event, cx: Context): void; seekBar: SliderState; volumeBar: SliderState; listScroll: ScrollHandle; root: string | null };
let copies = 0;

export class App {
  dir = folder();
  home = join(this.dir, "app"); project = join(this.dir, "project");
  props: Record<string, unknown> | undefined;
  machine: string | null = null;
  panes: Pane[] = [
    { pane: "agent", tab: "t1", terminal: "1", cwd: this.project, mod: null, status: "idle", program: { agent: "claude" } },
    { pane: "view", tab: "t1", terminal: null, cwd: null, mod: "showcase", status: null, program: { agent: null } },
  ];
  focus = "agent";
  clipboard: string | undefined;
  pasted: [pane: string, text: string | undefined][] = [];
  notes: string[] = [];
  /** What would have been heard or opened: "play song.wav 2.5". */
  did: string[] = [];
  players = 0;
  held: Held[] = [];
  holding: RegExp | null = null;
  watched = new Map<string, { early: string[]; tell: ((paths: string[]) => void) | null }>();
  command: (c: string) => void = () => {};
  closed = false;
  errors: unknown[] = [];
  timers: NodeJS.Timeout[] = [];
  stopped = false;
  due = false;
  size = { width: 420, height: 700 };
  screen = new El("div");
  view!: Showing;

  cx: Context = {
    focus_handle: () => ({ focus: () => { this.focus = "view"; } }),
    notify: () => { if (!this.due) { this.due = true; setImmediate(() => { this.due = false; this.draw(); }); } },
    spawn: body => { void (async () => { try { await body(this.cx); } catch (error) { this.errors.push(error); } })(); },
    sleep: async ms => { await sleep(ms, undefined, { ref: false }); if (this.closed) await never(); },
    stop_propagation: () => { this.stopped = true; },
    read_from_clipboard: () => this.clipboard,
    write_to_clipboard: text => { this.clipboard = text; },
    timer: { every: (ms, handler) => { this.timers.push(setInterval(() => handler(this.cx), ms)); } },
  };

  constructor() {
    mkdirSync(join(this.home, "mods"), { recursive: true });
    symlinkSync(MOD, join(this.home, "mods/showcase"), "junction");
    if (made) cpSync(made, join(this.home, "data/showcase/bin"), { recursive: true });
    write(join(this.project, ".git/HEAD"), "ref: refs/heads/main\n");
    write(join(this.project, ".git/index"), "DIRC");
  }

  /** Opens the view, as a copy of its own: nothing is left from the test before. */
  async open(props?: Record<string, unknown>) {
    app = this; // eslint-disable-line @typescript-eslint/no-this-alias
    this.props = props;
    const { default: Showcase } = await import(`${pathToFileURL(join(REPO, "herdr-app/src/main.ts"))}?${++copies}`) as { default: new () => Showing };
    this.view = new Showcase();
    this.view.init(undefined, this.cx);
    this.draw();
    this.screen.on.on_size_change?.(this.size, this.cx);
    return this;
  }
  draw() { if (!this.closed) this.screen = built.get(this.view.render(this.cx))!; }

  async exec(program: string, args: string[], timeout: number): Promise<Ran> {
    const [command = "", ...given] = args[0]?.endsWith("media.sh") || args[0]?.startsWith("=") ? args.slice(1) : [], about = given.join(" ");
    if (this.holding?.test(`${command} ${about}`)) await new Promise<void>(go => { this.held.push({ command, about, go }); });
    if (command === "language") return { code: 0, stdout: "en\n", stderr: "" };
    if (HEARD.has(command)) {
      if (command !== "hush") this.did.push([command, given[0]!.split(/[\\/]/).at(-1), command === "play" ? Number(Number(given[1]).toFixed(1)) : null].filter(part => part !== null).join(" "));
      return { code: 0, stdout: command === "play" ? `${++this.players}\n` : "", stderr: "" };
    }
    return new Promise<Ran>((done, fail) => {
      execFile(program, args, { env: env(), timeout, encoding: "utf8", maxBuffer: 1 << 26, windowsHide: true }, (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") fail(error); else done({ code: Number(error?.code ?? 0), stdout, stderr });
      });
    });
  }
  /** Programs that match wait. release() lets those go that match `which`, or all of them, and later ones too. */
  hold(what: RegExp) { this.holding = what; }
  async release(which?: RegExp) {
    if (!which) this.holding = null;
    const now = this.held.filter(h => !which || which.test(`${h.command} ${h.about}`));
    this.held = this.held.filter(h => !now.includes(h));
    for (const { go } of now) go();
    await sleep(0);
  }
  waits = (which: RegExp) => until(() => this.held.some(h => which.test(`${h.command} ${h.about}`))).then(ok => assert.ok(ok, `nothing waits for ${which}`));

  /** Writes a file, that many seconds ago, and tells the view of it. */
  make(name: string, content: string | Buffer, age = 0) {
    const file = write(join(this.project, name), content), at = Math.floor(Date.now() / 1000) - age;
    utimesSync(file, at, at);
    this.changed(name);
    return file;
  }
  remove(name: string) { rmSync(join(this.project, name)); this.changed(name); }
  changed(name: string) {
    const file = join(this.project, name);
    for (const [path, watch] of this.watched) if (file.startsWith(join(path, "/"))) {
      if (watch.tell) watch.tell([file]); else watch.early.push(file);
      watch.tell = null;
    }
  }

  // ---- reading and using what is drawn

  find(id: string) { const el = this.screen.all().find(e => e.id === id); assert.ok(el, `${id} isn't on the screen: ${this.screen.text}`); return el; }
  has(id: string) { return this.screen.all().some(e => e.id === id); }
  /** The rows: "name", or "  Version 1" for one below a file. ">" is before the chosen one, and "✓" after those with a tick. */
  get rows() {
    return (this.has("list") ? this.find("list").kids as El[] : []).map(row => {
      const words = row.kids.flatMap(kid => typeof kid === "string" ? [] : kid.all()).flatMap(e => e.kids.filter(kid => typeof kid === "string"));
      const name = words.find(word => word !== "✓")!;
      return `${row.calls.bg?.[0] === "#selected" ? ">" : ""}${row.calls.pl ? "  " : ""}${name}${words.includes("✓") ? " ✓" : ""}`;
    });
  }
  /** The name in the line below the preview, and all that is said about it. */
  get about() { return this.screen.kids.slice(2).filter(kid => typeof kid !== "string").find(kid => kid.id !== "list")?.text ?? ""; }
  /** What is between the filters and the name. */
  get preview() { return this.screen.kids[1] as El; }

  /** Waits until that is so. It says what is there instead, if it doesn't get so. */
  async until(what: () => unknown, message = String(what)) {
    if (!await until(() => { try { return what(); } catch { return false; } })) assert.fail(`${message}\nrows: ${JSON.stringify(this.rows)}\npreview: ${this.preview?.text}\nabout: ${this.about}`);
  }
  async lists(...rows: string[]) { await until(() => String(this.rows) === String(rows)); assert.deepEqual(this.rows, rows); }

  /** As with the mouse: what is in it hears of it first. */
  async click(id: string, e: Event = {}) {
    const path: El[] = [], down = (el: El): boolean => { path.unshift(el); if (el.id === id || el.kids.some(kid => typeof kid !== "string" && down(kid))) return true; path.shift(); return false; };
    assert.ok(down(this.screen), `${id} isn't on the screen: ${this.screen.text}`);
    for (const name of ["on_mouse_down", "on_click"]) {
      this.stopped = false;
      for (const el of path) if (!this.stopped) el.on[name]?.({ position: { x: 0, y: 0 }, ...e }, this.cx);
    }
    await this.drawn();
  }
  /** Presses the mouse at one point of an element, moves on to others and lets go there. It may leave the element.
   *  What is given between two points is done with the button still down. */
  async drag(id: string, from: [number, number], ...to: ([number, number] | (() => unknown))[]) {
    const el = this.find(id), width = Number(el.calls.w![0]), height = Number(el.calls.h![0]);
    const at = ([x, y]: [number, number]) => ({ position: { x: x + 12, y: y + 52 }, local_position: { x, y }, bounds: { width }, pressed_button: "left" });
    let last = from;
    const inside = () => last[0] >= 0 && last[1] >= 0 && last[0] <= width && last[1] <= height;
    el.on.on_mouse_down?.(at(from), this.cx);
    for (const point of to) {
      if (typeof point === "function") { await point(); continue; }
      last = point;
      this.moveMouse(at(point), inside() ? id : null);
      await this.drawn();
    }
    this.screen.on.on_window_mouse_up?.(at(last), this.cx);
    if (inside() && this.has(id)) this.find(id).on.on_click?.(at(last), this.cx);
    await this.drawn();
  }
  moveMouse(e: Event, over: string | null = null) {
    if (over && this.has(over)) this.find(over).on.on_mouse_move?.(e, this.cx);
    this.screen.on.on_window_mouse_move?.(e, this.cx);
  }
  async key(...keys: string[]) {
    for (const keystroke of keys) this.view.key({ keystroke, modifiers: {} }, this.cx);
    await this.drawn();
  }
  drawn = () => until(() => !this.due);

  async close() {
    await this.view.close();
    this.closed = true;
    for (const timer of this.timers) clearInterval(timer);
    for (const { go } of this.held) go();
    assert.deepEqual(this.errors, []);
  }
}
afterEach(async () => { if (app && !app.closed) await app.close(); });
