// Made from herdr-app/src/common.ts in github.com/tarumzu/herdr-showcase by `npm run build`.
// What the mod for the app and the plugin for the TUI have in common: which files, which words, how
// numbers are written. No imports: it runs in the app and in Node.

// What is listed. Source code and settings are left out: every edit would come up as the newest.
export const KINDS = [
  { id: "image", types: "png jpg jpeg gif webp svg bmp tif tiff heic avif" },
  { id: "sound", types: "mp3 wav m4a aac aif aiff flac caf ogg opus" },
  { id: "video", types: "mp4 mov m4v webm" },
  { id: "doc", types: "pdf md markdown txt csv tsv html htm docx xlsx pptx rtf" },
  { id: "other", types: "apk aab ipa zip dmg" }, // and any other file that is opened by hand
];
const SKIPPED = /\/(node_modules|\.git|\.venv|venv|site-packages|__MACOSX|Pods|DerivedData|\.gradle|\.next|\.cache|build\/intermediates)(\/|$)/;
/** In a folder of the project where media.sh doesn't look either. The project itself may be in one.
 *  Worktrees aren't known here: what changes in them only makes it look once more. */
export const skipped = (root, path) => SKIPPED.test(path.startsWith(root) ? path.slice(root.length) : path);
export const HTML = /\.html?$/i, SVG = /\.svg$/i;
export const MARKDOWN = /\.(md|markdown)$/i, PLAIN = /\.(txt|csv|tsv)$/i, PDF = /\.pdf$/i;
// Sounds that the system's player can't read: they are played from a copy as WAV.
export const copied = (path, windows) => (windows ? /\.(aiff?|caf)$/i : /\.(ogg|opus)$/i).test(path);
const APP = /\.(apk|aab|ipa)$/i; // for a phone: nothing on a computer opens them
// Opening a program or a script would run it. An agent can give any file, so only what is known to be harmless is opened.
const HARMLESS = /\.(json|jsonl|log|xml|ya?ml|toml|ini|css|odt|ods|odp|epub|psd|ico|mkv|avi)$/i;
export const opens = (path) => !APP.test(path) && (kindOf(path) !== null || HARMLESS.test(path));
// A change to one of these on Windows is no folder that was moved in, whatever else has a dot in its name.
export const SOURCE = /\.([cm]?[jt]sx?|json|css|scss|vue|svelte|py|rb|rs|go|java|kt|swift|[ch](pp|s|xx)?|hpp|php|lua|sh|ps1|sql|ya?ml|toml|ini|xml|gradle|lock|log|tmp|swp|bak|map|pyc|class|o|obj|dll|exe|pdb)$/i;

// Japanese if it is the first of the system's languages, else English.
export const WORDS = {
  en: {
    all: "All", image: "Images", sound: "Audio", video: "Video", doc: "Docs", other: "Other", follow: "Latest", followShort: "Latest", close: "Close", shared: "Shared first", updated: "Last updated",
    hand: "To agent", handPart: "Part to agent", mark: "Mark", drag: "Drag over a part",
    part: (file, [left, top, right, bottom], [width, height]) => `(${file}: the part at x ${left}-${right}, y ${top}-${bottom} of ${width}x${height})`,
    asking: "The agent is waiting for an answer. Give it one first.", cantHand: "Couldn't hand this file over",
    version: "Version", compare: "Compare", tick: "Tick pictures in the list", most: (n) => `Up to ${n}`, current: "Now",
    copy: "Copy path", open: "Open", copied: "Path copied", folder: "Folder", firstOnly: "start only",
    now: "just now", minutes: (n) => `${n} min ago`, hours: (n) => `${n} h ago`, days: (n) => `${n} d ago`,
    looking: "Looking for files…", loading: "Loading…",
    none: "Nothing here yet", noneHint: "Images, audio, video, documents and packages made in this folder show up here",
    remote: "Folders on another machine aren't supported", wsl: "Folders in WSL aren't supported yet", unreadable: "Couldn't read the folder",
    broken: "Couldn't preview this file", brokenHint: "It may be damaged, or in a format that isn't supported",
    volume: "Volume", muted: "muted",
    needs: (name) => `This needs ${name}, which isn't installed`,
    cut: "Only the start is shown. Open the file to see the rest.",
    missing: (path) => `File not found: ${path}`, cantPlay: "Couldn't play this file", cantOpen: "Couldn't open this file",
  },
  ja: {
    all: "すべて", image: "画像", sound: "音声", video: "動画", doc: "文書", other: "その他", follow: "最新を追う", followShort: "最新", close: "閉じる", shared: "共有順", updated: "更新順",
    hand: "AI に渡す", handPart: "囲んだ所を渡す", mark: "囲む", drag: "ドラッグで囲んでください",
    part: (file, [left, top, right, bottom], [width, height]) => `(${file}: ${width}x${height} のうち x ${left}-${right}, y ${top}-${bottom} の部分)`,
    asking: "AI が返事を待っています。先に答えてください", cantHand: "このファイルは渡せませんでした",
    version: "バージョン", compare: "比べる", tick: "一覧で画像にチェックしてください", most: (n) => `${n}枚まで`, current: "今",
    copy: "パスをコピー", open: "開く", copied: "パスをコピーしました", folder: "フォルダ", firstOnly: "先頭だけ表示",
    now: "たった今", minutes: (n) => `${n}分前`, hours: (n) => `${n}時間前`, days: (n) => `${n}日前`,
    looking: "探しています…", loading: "読み込み中…",
    none: "まだ何もありません", noneHint: "画像・音声・動画・文書・アプリのファイルがこのフォルダに作られると、ここに出ます",
    remote: "別のマシンのフォルダには未対応です", wsl: "WSL のフォルダにはまだ対応していません", unreadable: "フォルダを読めませんでした",
    broken: "プレビューできませんでした", brokenHint: "ファイルが壊れているか、対応していない形式です",
    volume: "音量", muted: "消音",
    needs: (name) => `これを見るには ${name} のインストールが必要です`,
    cut: "長いので途中まで表示しています。全体はファイルを開くと見られます",
    missing: (path) => `ファイルが見つかりません: ${path}`, cantPlay: "再生できませんでした", cantOpen: "開けませんでした",
  },
};
export const typeOf = (path) => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";
export const kindOf = (path) => KINDS.find(k => k.types.split(" ").includes(typeOf(path)))?.id ?? null;
// How a document is drawn: its text, its pages, or the one picture Quick Look makes of it.
export const drawnAs = (path) => PDF.test(path) ? "pages" : MARKDOWN.test(path) || PLAIN.test(path) || !kindOf(path) ? "text" : "look";
export const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const bytes = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export const stamp = (mtime) => {
  const d = new Date(mtime * 1000), two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** The volume is kept in a file that the players look at while they play: how loud, 0 to 1, and the level to show, 1 to
 *  100. That is the level to go back to, so it stays when the sound is muted. Ears need more than half for half as loud. */
export const volumeText = ({ level, muted }) => `${muted ? 0 : ((level / 100) ** 2).toFixed(4)} ${level}`;
export function volumeFrom(text, other = { level: 100, muted: false }) {
  const [loud, level] = text.trim().split(" ").map(Number);
  return level >= 1 && level <= 100 ? { level: Math.round(level), muted: loud === 0 } : other; // not there yet, or half written
}
/** The volume after it is set to `to`, 0 to 100. At 0 it is muted, and `before` is the level to go back to. */
export const volumeAt = (to, before) => to >= 1 ? { level: Math.min(100, Math.round(to)), muted: false } : { level: before, muted: true };
/** One step up or down; the first one up from muted only brings the sound back. */
export const volumeStep = ({ level, muted }, by) => muted ? { level, muted: by < 0 } : volumeAt(level + by, level);

// Pictures that are kept as they are, to compare with once they change. What is drawn of any other file is a PNG.
const KEPT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
export const isKept = (path) => KEPT.test(path);
export const keptType = (path) => KEPT.test(path) ? typeOf(path) : "png";
/** The files that a scan found, or those of some files that are still there. */
export const files = (out) => out.split("\n").filter(line => line.includes("\t")).map((line) => {
  const [mtime, size, ...rest] = line.split("\t"), path = rest.join("\t");
  return { path, mtime: Number(mtime), size: Number(size), kind: kindOf(path) ?? "other" };
});
/** Whether a scan left something out that Git may just be writing in a worktree. Nothing tells when that is done. */
export const unfinished = (out) => /^busy$/m.test(out);

const versions = (out) => out.split("\n").filter(Boolean).map((line) => {
  const [mtime, name = ""] = line.split("\t");
  return { file: name, mtime: Number(mtime), size: parseInt(name.split("-")[2], 10) };
});
/** The earlier versions of all those files, oldest first, by the file's path. */
export async function versionsOf(media, cache, items, keyOf) {
  const found = versions(await media("before", cache, ...items.flatMap(i => [keyOf(i), keptType(i.path)]))), of = (name) => name.split("-")[0];
  const all = {};
  for (const item of items) { const own = found.filter(v => of(v.file) === of(keyOf(item))); if (own.length) all[item.path] = own; }
  return all;
}
/** Looks in the cache for earlier copies of what is shown, a picture or what was drawn of a document, and notes them there. */
export async function findVersions(media, cache, item, shown) {
  const { key, file, w, h } = shown, type = keptType(item.path);
  if ((!file && shown.status !== "error") || shown.pages || item.kind === "video") return;
  if (file && isKept(item.path) && baseName(file) !== `${key}.${type}`) await media("stash", cache, item.path, key); // what is shown was made from it
  const before = versions(await media("before", cache, key, type));
  if (before.length && !shown.before) Object.assign(shown, { before, at: before.length, now: { file, w, h } });
}
/** Shows one of them, counted from the oldest; the last is the file as it is now. `draw(file, name)` makes what can be shown. */
export async function showVersion(shown, n, draw) {
  const { before, now } = shown;
  if (!before || !now) return;
  n = clamp(n, 0, before.length);
  if (n === shown.at) return;
  shown.at = n;
  const version = before[n], seen = version ? await draw(version.file, `${version.file.replace(/\.\w+$/, "")}.v`).catch(() => null) : now;
  if (shown.at !== n) return; // turned again meanwhile
  if (seen) { Object.assign(shown, seen); return; }
  before.splice(n, 1); // swept away, or damaged
  shown.at = undefined;
  await showVersion(shown, n, draw);
}
/** The earlier version that is shown, if it isn't the file as it is now. */
export const versionShown = (shown) => shown?.before?.[shown.at ?? 0] ?? null;

export const FITTED = { scale: null, x: 0.5, y: 0.5 };
const SCALES = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
/** Where a picture of that size goes in the box. */
export function laid(own, box, look) {
  const fit = Math.min(1, box.width / own.width, box.height / own.height), scale = look.scale ?? fit;
  const width = Math.max(1, Math.round(own.width * scale)), height = Math.max(1, Math.round(own.height * scale));
  const along = (size, room, at) => Math.round(size <= room ? (room - size) / 2 : clamp(room / 2 - at * size, room - size, 0));
  return { fit, scale, width, height, left: along(width, box.width, look.x), top: along(height, box.height, look.y) };
}
/** The same, moved by so many pixels. It stops at the picture's edges. */
export function moved(own, box, look, by) {
  const at = laid(own, box, look), middle = (size, room, from) => size <= room ? 0.5 : clamp((room / 2 - from) / size, room / 2 / size, 1 - room / 2 / size);
  return { scale: look.scale, x: middle(at.width, box.width, at.left + by.x), y: middle(at.height, box.height, at.top + by.y) };
}
/** The same at another scale. What is at that point of the box stays there. */
export function zoomed(own, box, look, to, at = { x: box.width / 2, y: box.height / 2 }) {
  const was = laid(own, box, look), scale = clamp(to, Math.min(SCALES[0], was.fit), Math.max(...SCALES));
  const part = (from, size, p) => clamp((p - from) / size, 0, 1);
  const x = part(was.left, was.width, at.x) + (box.width / 2 - at.x) / (own.width * scale), y = part(was.top, was.height, at.y) + (box.height / 2 - at.y) / (own.height * scale);
  return moved(own, box, { scale, x, y }, { x: 0, y: 0 });
}
/** Which point of a picture is at that point of the box, 0 to 1. What is beside the picture counts as its edge. */
export function pointIn(own, box, look, at) {
  const { left, top, width, height } = laid(own, box, look);
  return { x: clamp((at.x - left) / width, 0, 1), y: clamp((at.y - top) / height, 0, 1) };
}
/** Its left, top, right and bottom in pixels of a picture of that size. All that it touches is in it. */
export function edges([a, b], [width = 1, height = 1]) {
  const low = (p, q, size) => Math.min(Math.floor(Math.min(p, q) * size), size - 1), high = (p, q, size) => Math.ceil(Math.max(p, q) * size);
  const left = low(a.x, b.x, width), top = low(a.y, b.y, height);
  return [left, top, Math.max(high(a.x, b.x, width), left + 1), Math.max(high(a.y, b.y, height), top + 1)];
}
/** The columns and the size of each when so many pictures share a box, with a caption above each. `large` says how large
 *  they get in a cell of that size: the most of it wins, and then fewer rows. */
export function tiled(count, box, gap, caption, large) {
  const ways = Array.from({ length: count }, (_, i) => {
    const columns = count - i, rows = Math.ceil(count / columns);
    const cell = { width: Math.max(1, Math.floor((box.width - gap * (columns - 1)) / columns)), height: Math.max(1, Math.floor((box.height - gap * (rows - 1)) / rows) - caption) };
    return { columns, cell, size: large(cell) };
  });
  return ways.reduce((best, way) => way.size > best.size ? way : best);
}
/** What to call each of the pictures that are compared: no more than it takes to tell them apart. */
export const captions = (picks, current, old) => picks.map(({ path, version }) => {
  const others = picks.filter(p => p.path !== path), end = (path, parts) => path.split("/").slice(-parts).join("/");
  let parts = 1;
  while (parts < path.split("/").length && others.some(p => end(p.path, parts) === end(path, parts))) parts++;
  const name = end(path, parts);
  return [others.length ? name : null, version ? old(path, version) : picks.some(p => p.path === path && p.version) ? current : null].filter(Boolean).join(" · ");
});
/** Cuts a text into parts of up to n: the rest if it fits, else up to one of "/._- " in the second half, or just n. */
const parts = (n) => new RegExp(`.{1,${n}}$|.{${n / 2},${n - 1}}[/._ -](?!\\p{M})|.{1,${n}}(?!\\p{M})|.{1,${n}}`, "gsu");
const LETTERS = parts(60), WIDE = parts(36);
/** A name or a path in lines, because Herdr's label doesn't wrap: of 60 letters, or of 36 if some are as wide as those
 *  of Japanese. A mark stays with its letter. */
export const folded = (text) => (text.match(/[\u2e80-\uffff]/.test(text) ? WIDE : LETTERS) ?? []).join("\n");
/** The next round scale. */
export const nextScale = (scale, by) => by > 0 ? SCALES.find(s => s > scale * 1.01) ?? SCALES.at(-1) : SCALES.findLast(s => s < scale * 0.99) ?? Math.min(scale, SCALES[0]);

/** A path as it is typed when a file is dropped on a terminal, and a space to write on after it. Null if the name holds
 *  what a terminal acts on: a line break in it would run what comes next. */
export function typed(path, windows) {
  if (/[\p{Cc}\u2028\u2029]/u.test(path)) return null;
  if (windows) return `${/[^\p{L}\p{M}\p{N}_.\\/:~-]/u.test(path) ? `"${path}"` : path} `;
  return `${path.replace(/[^\p{L}\p{M}\p{N}_./:@%+,=~-]/gu, "\\$&")} `;
}
/** What follows a picture that is given to an agent. The agent takes a path that is pasted alone for the picture itself,
 *  and Codex tells its model no more than where a copy is. So this says which file it is. */
export const named = (file, folder) => kindOf(file) === "image" && !SVG.test(file) ? `(${within(folder, file)}) ` : null;
/** Which terminal gets a file: the one that was used last if an agent runs in it, or else the first with an agent. */
export const partner = (all, last, agent) => last && agent(last) ? last : all.find(agent) ?? last ?? null;

/** Paths on Windows, where the programs asked for them and the views write them with "/". */
export const slashes = (path) => path.replace(/^\\\\\?\\(UNC\\)?/, (_, share) => share ? "//" : "").replaceAll("\\", "/");
/** What a file is called in that folder, or its whole path if it is elsewhere. */
export const within = (folder, path) => folder && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path;
export const backslashes = (path) => path.replaceAll("/", "\\");

/** What media.sh is elsewhere. On Windows, which has no sh, platform/windows/showcase.exe takes its place.
 *  build.ps1 makes that in `folder` when it is first asked for something, and again after an update.
 *  `run(program, arguments, milliseconds)` gives { code, stdout, stderr }, or rejects if there is no such program. */
export function windowsMedia(mod, folder, run) {
  const from = `${mod}/platform/windows`, ask = (args) => run(`${folder}/showcase.exe`, [`=${from}/showcase.cs`, ...args], 60000);
  let making = null;
  return async args => {
    const start = Date.now();
    let r = await ask(args).catch(error => { if (Date.now() - start > 30000) throw error; return null; }); // it took too long, or isn't there
    if (!r || r.code === 9) {
      making ??= run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", `${from}/build.ps1`, folder], 300000).finally(() => { making = null; });
      const made = await making;
      if (made.code !== 0) throw new Error(made.stderr.trim() || "can't make showcase.exe");
      r = await ask(args);
    }
    return r;
  };
}

/** What a program said when it failed, or else what went wrong. */
export function errorText(error) {
  const { stderr, message } = (error ?? {});
  return String(stderr || message || error).trim();
}
/** The program that media.sh found missing, if that is why it failed. */
export const missingFrom = (error) => /^needs: (.+)$/m.exec(errorText(error))?.[1] ?? null;

export function since(mtime, words) {
  const s = Math.max(0, Date.now() / 1000 - mtime);
  if (s < 60) return words.now;
  if (s < 3600) return words.minutes(Math.floor(s / 60));
  if (s < 86400) return words.hours(Math.floor(s / 3600));
  return words.days(Math.floor(s / 86400));
}
