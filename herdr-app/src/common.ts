// What the mod for the app and the plugin for the TUI have in common: which files, which words, how
// numbers are written. No imports: it runs in the app and in Node.

export type Kind = "image" | "sound" | "video" | "doc" | "other";
/** A file as it is listed: `mtime` in seconds, `size` in bytes. */
export type Item = { path: string; mtime: number; size: number; kind: Kind };
/** What the preview holds: `key` tells which file, in which state of it. The rest depends on its kind. */
export type Shown = {
  key: string; status: "loading" | "ready" | "error"; needs?: string | null;
} & Loaded;
export type Loaded = {
  file?: string; w?: number; h?: number; own?: number[] | null; firstOnly?: boolean; paper?: boolean; // a picture of it
  page?: number; pages?: number; want?: number;  // pages; `want` is the one that was asked for last
  play?: string; duration?: number; peaks?: number[];
  text?: string; cut?: boolean;
};
export type Volume = { level: number; muted: boolean };
export type Lang = keyof typeof WORDS;
/** Every language has the words of the English one. */
export type Words = typeof WORDS.en;
export type Ran = { code: number; stdout: string; stderr: string };
/** Runs a program; the last argument is how many milliseconds it may take. */
export type Run = (program: string, args: string[], timeout: number) => Promise<Ran>;

// What is listed. Source code and settings are left out: every edit would come up as the newest.
export const KINDS: { id: Kind; types: string }[] = [
  { id: "image", types: "png jpg jpeg gif webp svg bmp tif tiff heic avif" },
  { id: "sound", types: "mp3 wav m4a aac aif aiff flac caf ogg opus" },
  { id: "video", types: "mp4 mov m4v webm" },
  { id: "doc", types: "pdf md markdown txt csv tsv html htm docx xlsx pptx rtf" },
  { id: "other", types: "apk aab ipa zip dmg" }, // and any other file that is opened by hand
];
// Changes in these folders don't matter: media.sh doesn't look there either.
export const SKIPPED = /\/(node_modules|\.git|\.venv|venv|site-packages|__MACOSX|Pods|DerivedData|\.gradle|\.next|\.cache|build\/intermediates)(\/|$)/;
export const HTML = /\.html?$/i, SVG = /\.svg$/i;
export const MARKDOWN = /\.(md|markdown)$/i, PLAIN = /\.(txt|csv|tsv)$/i, PDF = /\.pdf$/i;
// Sounds that the system's player can't read: they are played from a copy as WAV.
export const copied = (path: string, windows: boolean) => (windows ? /\.(aiff?|caf)$/i : /\.(ogg|opus)$/i).test(path);
const APP = /\.(apk|aab|ipa)$/i; // for a phone: nothing on a computer opens them
// Opening a program or a script would run it. An agent can give any file, so only what is known to be harmless is opened.
const HARMLESS = /\.(json|jsonl|log|xml|ya?ml|toml|ini|css|odt|ods|odp|epub|psd|ico|mkv|avi)$/i;
export const opens = (path: string) => !APP.test(path) && (kindOf(path) !== null || HARMLESS.test(path));
// A change to one of these on Windows is no folder that was moved in, whatever else has a dot in its name.
export const SOURCE = /\.([cm]?[jt]sx?|json|css|scss|vue|svelte|py|rb|rs|go|java|kt|swift|[ch](pp|s|xx)?|hpp|php|lua|sh|ps1|sql|ya?ml|toml|ini|xml|gradle|lock|log|tmp|swp|bak|map|pyc|class|o|obj|dll|exe|pdb)$/i;

// Japanese if it is the first of the system's languages, else English.
export const WORDS = {
  en: {
    all: "All", image: "Images", sound: "Audio", video: "Video", doc: "Docs", other: "Other", follow: "Latest", followShort: "Latest", close: "Close",
    hand: "To agent", asking: "The agent is waiting for an answer. Give it one first.", cantHand: "Couldn't hand this file over",
    copy: "Copy path", open: "Open", copied: "Path copied", folder: "Folder", firstOnly: "start only",
    now: "just now", minutes: (n: number) => `${n} min ago`, hours: (n: number) => `${n} h ago`, days: (n: number) => `${n} d ago`,
    looking: "Looking for files…", loading: "Loading…",
    none: "Nothing here yet", noneHint: "Images, audio, video, documents and packages made in this folder show up here",
    remote: "Folders on another machine aren't supported", wsl: "Folders in WSL aren't supported yet", unreadable: "Couldn't read the folder",
    broken: "Couldn't preview this file", brokenHint: "It may be damaged, or in a format that isn't supported",
    volume: "Volume", muted: "muted",
    needs: (name: string) => `This needs ${name}, which isn't installed`,
    cut: "Only the start is shown. Open the file to see the rest.",
    missing: (path: string) => `File not found: ${path}`, cantPlay: "Couldn't play this file", cantOpen: "Couldn't open this file",
  },
  ja: {
    all: "すべて", image: "画像", sound: "音声", video: "動画", doc: "文書", other: "その他", follow: "最新を追う", followShort: "最新", close: "閉じる",
    hand: "AI に渡す", asking: "AI が返事を待っています。先に答えてください", cantHand: "このファイルは渡せませんでした",
    copy: "パスをコピー", open: "開く", copied: "パスをコピーしました", folder: "フォルダ", firstOnly: "先頭だけ表示",
    now: "たった今", minutes: (n: number) => `${n}分前`, hours: (n: number) => `${n}時間前`, days: (n: number) => `${n}日前`,
    looking: "探しています…", loading: "読み込み中…",
    none: "まだ何もありません", noneHint: "画像・音声・動画・文書・アプリのファイルがこのフォルダに作られると、ここに出ます",
    remote: "別のマシンのフォルダには未対応です", wsl: "WSL のフォルダにはまだ対応していません", unreadable: "フォルダを読めませんでした",
    broken: "プレビューできませんでした", brokenHint: "ファイルが壊れているか、対応していない形式です",
    volume: "音量", muted: "消音",
    needs: (name: string) => `これを見るには ${name} のインストールが必要です`,
    cut: "長いので途中まで表示しています。全体はファイルを開くと見られます",
    missing: (path: string) => `ファイルが見つかりません: ${path}`, cantPlay: "再生できませんでした", cantOpen: "開けませんでした",
  },
};
export const typeOf = (path: string) => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";
export const kindOf = (path: string): Kind | null => KINDS.find(k => k.types.split(" ").includes(typeOf(path)))?.id ?? null;
// How a document is drawn: its text, its pages, or the one picture Quick Look makes of it.
export const drawnAs = (path: string) => PDF.test(path) ? "pages" : MARKDOWN.test(path) || PLAIN.test(path) || !kindOf(path) ? "text" : "look";
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const bytes = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export const stamp = (mtime: number) => {
  const d = new Date(mtime * 1000), two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** The volume is kept in a file that the players look at while they play: how loud, 0 to 1, and the level to show, 1 to
 *  100. That is the level to go back to, so it stays when the sound is muted. Ears need more than half for half as loud. */
export const volumeText = ({ level, muted }: Volume) => `${muted ? 0 : ((level / 100) ** 2).toFixed(4)} ${level}`;
export function volumeFrom(text: string, other: Volume = { level: 100, muted: false }): Volume {
  const [loud, level] = text.trim().split(" ").map(Number);
  return level >= 1 && level <= 100 ? { level: Math.round(level), muted: loud === 0 } : other; // not there yet, or half written
}
/** The volume after it is set to `to`, 0 to 100. At 0 it is muted, and `before` is the level to go back to. */
export const volumeAt = (to: number, before: number): Volume => to >= 1 ? { level: Math.min(100, Math.round(to)), muted: false } : { level: before, muted: true };
/** One step up or down; the first one up from muted only brings the sound back. */
export const volumeStep = ({ level, muted }: Volume, by: number): Volume => muted ? { level, muted: by < 0 } : volumeAt(level + by, level);

/** A path as it is typed when a file is dropped on a terminal, and a space to write on after it. Null if the name holds
 *  what a terminal acts on: a line break in it would run what comes next. */
export function typed(path: string, windows: boolean) {
  if (/[\p{Cc}\u2028\u2029]/u.test(path)) return null;
  if (windows) return `${/[^\p{L}\p{M}\p{N}_.\\/:~-]/u.test(path) ? `"${path}"` : path} `;
  return `${path.replace(/[^\p{L}\p{M}\p{N}_./:@%+,=~-]/gu, "\\$&")} `;
}
/** Which terminal gets a file: the one that was used last if an agent runs in it, or else the first with an agent. */
export const partner = <P>(all: P[], last: P | undefined, agent: (pane: P) => boolean): P | null => last && agent(last) ? last : all.find(agent) ?? last ?? null;

/** Paths on Windows, where the programs asked for them and the views write them with "/". */
export const slashes = (path: string) => path.replace(/^\\\\\?\\(UNC\\)?/, (_, share: string | undefined) => share ? "//" : "").replaceAll("\\", "/");
export const backslashes = (path: string) => path.replaceAll("/", "\\");

/** What media.sh is elsewhere. On Windows, which has no sh, platform/windows/showcase.exe takes its place.
 *  build.ps1 makes that in `folder` when it is first asked for something, and again after an update.
 *  `run(program, arguments, milliseconds)` gives { code, stdout, stderr }, or rejects if there is no such program. */
export function windowsMedia(mod: string, folder: string, run: Run): (args: string[]) => Promise<Ran> {
  const from = `${mod}/platform/windows`, ask = (args: string[]) => run(`${folder}/showcase.exe`, [`=${from}/showcase.cs`, ...args], 60000);
  let making: Promise<Ran> | null = null;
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
export function errorText(error: unknown): string {
  const { stderr, message } = (error ?? {}) as { stderr?: string; message?: string };
  return String(stderr || message || error).trim();
}
/** The program that media.sh found missing, if that is why it failed. */
export const missingFrom = (error: unknown) => /^needs: (.+)$/m.exec(errorText(error))?.[1] ?? null;

export function since(mtime: number, words: Words) {
  const s = Math.max(0, Date.now() / 1000 - mtime);
  if (s < 60) return words.now;
  if (s < 3600) return words.minutes(Math.floor(s / 60));
  if (s < 86400) return words.hours(Math.floor(s / 3600));
  return words.days(Math.floor(s / 86400));
}
