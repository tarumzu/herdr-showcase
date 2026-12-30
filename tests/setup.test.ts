// What people copy from the README, the plugin for OpenCode, and the wording in both languages.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { KINDS, opens, windowsMedia } from "../herdr-app/src/common.ts";
import { MOD, REPO, WINDOWS, copy, env, folder, read, until, write } from "./helpers.ts";

const readme = read(join(REPO, "README.md")), agents = read(join(REPO, "docs/agents.md")), INSTALLED = "~/.config/herdr-app/mods/showcase/";
const part = (agent: string) => {
  const found = agents.match(new RegExp(`<summary><b>${agent}</b>[^]*?\`\`\`\\w+\\n([^]*?)\`\`\``));
  assert.ok(found, `no part for ${agent}`);
  return found[1]!;
};

const command = `sh ${INSTALLED}on-read.sh`;
type Hook = { command?: string; bash?: string; matcher: string; hooks: object[] };
const group = (config: Hook[]) => { assert.equal(config.length, 1); assert.deepEqual(config[0].hooks, [{ type: "command", command }]); return config[0]!.matcher; };
const hooks: Record<string, (c: { hooks: Record<string, Hook[]> }) => string> = {
  "Claude Code": c => group(c.hooks.PostToolUse!),
  "Codex": c => group(c.hooks.PostToolUse!),
  "Gemini CLI": c => group(c.hooks.AfterTool!),
  "Cursor": c => { const h = c.hooks.postToolUse![0]!; assert.equal(h.command, command); return h.matcher; },
  "GitHub Copilot CLI": c => { const h = c.hooks.postToolUse![0]!; assert.equal(h.bash, command); return h.matcher; },
};
for (const [agent, tool] of Object.entries(hooks)) test(`the page for agents: the hook for ${agent} names a tool that on-read.sh knows`, () => {
  const [, known] = read(join(MOD, "on-read.sh")).match(/IN\((.*?)\)/)!;
  assert.ok(JSON.parse(`[${known}]`).includes(tool(JSON.parse(part(agent)))));
});

test("README and the page for agents: every file they point to exists", () => {
  const paths = [...`${readme}${agents}`.matchAll(/(?:~|\$HOME)\/\.config\/herdr-app\/mods\/showcase\/([\w./-]*\w)/g)].map(m => join(MOD, m[1]));
  const links = [["README.md", readme], ["docs/agents.md", agents], ["herdr-app/README.md", read(join(REPO, "herdr-app/README.md"))]]
    .flatMap(([page, text]) => [...text!.matchAll(/\]\(([\w./-]+)(?:#[\w-]+)?\)/g)].map(m => join(REPO, dirname(page!), m[1])));
  assert.ok(paths.length > 5 && links.length > 4);
  for (const path of [...paths, ...links]) assert.ok(existsSync(path), path);
});

test("OpenCode's plugin passes on what the read tool read, in both versions", { skip: WINDOWS }, async t => {
  const home = folder(), log = join(home, "log"), mod = join(home, ".config/herdr-app/mods/showcase");
  write(join(mod, "on-read.sh"), `line=$(cat); printf '%s\\n' "$line" >> '${log}'\n`);
  write(join(home, "package.json"), '{"type":"module"}');
  const saved = { HOME: process.env.HOME, HC_TERMINAL_ID: process.env.HC_TERMINAL_ID };
  t.after(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  process.env.HOME = home;
  process.env.HC_TERMINAL_ID = "t1";
  const { default: plugin } = await import(pathToFileURL(copy("opencode.js", join(home, "showcase.js"))).href);
  const lines = () => read(log).split("\n").filter(Boolean).map(l => JSON.parse(l));

  const v1 = (await plugin.server({ directory: "/work" }))["tool.execute.after"];
  await v1({ tool: "bash", args: { command: "ls" } }, {});
  await v1({ tool: "read", args: { filePath: "a.png" } }, {});
  assert.ok(await until(() => lines().length === 1));
  assert.deepEqual(lines()[0], { tool_name: "Read", tool_input: { filePath: "a.png" }, cwd: "/work" });

  let v2: ((e: object) => void) | undefined;
  await plugin.setup({ tool: { hook: async (name: string, f: typeof v2) => { assert.equal(name, "execute.after"); v2 = f; } } });
  v2!({ tool: "read", status: "error", input: { path: "b.png" } });
  v2!({ tool: "read", status: "completed", input: { path: "c.png" } });
  assert.ok(await until(() => lines().length === 2));
  assert.deepEqual(lines()[1].tool_input, { path: "c.png" });
});

test("English and Japanese have the same wording", () => {
  const [, source] = read(join(MOD, "common.js")).match(/^export const WORDS = (\{[^]*?^\});/m)!;
  const { en, ja } = new Function(`return ${source}`)();
  assert.deepEqual(Object.keys(ja).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) assert.equal(typeof ja[key], typeof en[key], key);
});

test("open passes on every type that is listed, but for those with a better place to go", () => {
  const listed = [...read(join(MOD, "common.js")).matchAll(/^ {2}\{ id: "\w+", types: "(.*?)" \}/gm)].flatMap(m => m[1].split(" "));
  const passed = [...read(join(MOD, "bin/open")).matchAll(/^ {4}(\w+(?: \| \w+)+)\) ;;$/gm)].flatMap(m => m[1].split(" | "));
  assert.ok(listed.length > 30);
  assert.deepEqual(listed.filter(type => !passed.includes(type)).sort(), ["dmg", "htm", "html", "zip"]);
  assert.deepEqual(passed.filter(type => !listed.includes(type)), []);
});

test("the page for agents: what it says for Windows names what is made there", () => {
  const [, command] = agents.match(/^ *(C:\/Users\/you\/\S+ on-read)$/m)!, exe = "/.config/herdr-app/data/showcase/bin/showcase-cli.exe";
  assert.equal(command, `C:/Users/you${exe} on-read`);
  assert.ok(read(join(MOD, "opencode.js")).includes("/data/showcase/bin/showcase.exe"));
  assert.ok(agents.includes(`C:/Users/you${exe} show <file>`));
  const known = [...read(join(MOD, "platform/windows/showcase.cs")).matchAll(/^ {6}case "([\w-]+)":/gm)].map(m => m[1]);
  const asked = [...`${read(join(MOD, "main.js"))}${read(join(REPO, "herdr-tui/showcase.ts"))}`.matchAll(/\bmedia\("(\w+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(asked)].filter(c => !known.includes(c)), []);
});

test("README: each system has its own part, with what is right there", () => {
  const systems = Object.fromEntries([...readme.matchAll(/<summary><b>(macOS|Linux|Windows 10 or 11)<\/b><\/summary>([^]*?)<\/details>/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(Object.keys(systems), ["macOS", "Linux", "Windows 10 or 11"]);
  const toml = read(join(REPO, "herdr-plugin.toml"));
  for (const [name, text] of Object.entries(systems)) {
    const [, id] = text.match(/^command = "tarumzu\.showcase\.([\w-]+)"$/m)!, system = name.split(" ")[0].toLowerCase();
    const action = toml.split("\n[[").find(part => part.startsWith(`actions]]\nid = "${id}"\n`));
    assert.match(action ?? "", new RegExp(`^platforms = .*"${system}"`, "m"), name);
    assert.ok(text.includes("herdr plugin install tarumzu/herdr-showcase"), name);
  }
  assert.ok(systems.macOS.includes("/mods/showcase/bin:$PATH") && systems.Linux.includes("/mods/showcase/bin/linux:$PATH"));
});

test("README: the steps for this system install the mod, and update it", () => {
  const system = ({ darwin: "macOS", linux: "Linux", win32: "Windows 10 or 11" } as Record<string, string>)[process.platform]!;
  const [, text] = readme.match(new RegExp(`<summary><b>${system}</b></summary>([^]*?)</details>`))!;
  const steps = (what: string) => [...text.matchAll(/```(?:sh|powershell)\n([^]*?)```/g)].map(m => m[1]).find(s => s.includes(what))!;
  const home = folder(), origin = join(home, "origin"), work = join(home, "work"), mods = join(home, ".config/herdr-app/mods"), bin = join(home, "bin");
  // The real address leads to a repository made here, and herdr-app only has to be there.
  const vars = env({ HOME: home, USERPROFILE: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2), GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `url.${origin.replaceAll("\\", "/")}.insteadOf`, GIT_CONFIG_VALUE_0: "https://github.com/tarumzu/herdr-showcase.git" });
  const path = Object.keys(vars).find(name => name.toUpperCase() === "PATH")!;
  vars[path] = `${bin}${WINDOWS ? ";" : ":"}${vars[path]}`;
  const run = (program: string, args: string[], cwd: string) => {
    const r = spawnSync(program, args, { cwd, env: vars, encoding: "utf8", timeout: 60000 });
    assert.equal(r.status, 0, `${program} ${args.join(" ")}\n${r.stdout}${r.stderr}${r.error ?? ""}`);
  };
  const follow = (script: string) => WINDOWS ? run("powershell.exe", ["-NoProfile", "-Command", `$ErrorActionPreference = "Stop"\n${script}`], work) : run("/bin/sh", ["-ec", script], work);
  const publish = (files: Record<string, string>) => {
    for (const [name, content] of Object.entries(files)) write(join(origin, "herdr-app/mods/showcase", name), content);
    run("git", ["add", "-A"], origin);
    run("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x"], origin);
  };
  for (const dir of [origin, work, mods]) mkdirSync(dir, { recursive: true });
  write(join(bin, WINDOWS ? "herdr-app.cmd" : "herdr-app"), WINDOWS ? "@exit /b 0\r\n" : "#!/bin/sh\n", 0o755);
  run("git", ["init", "-q", "-b", "main"], origin);
  publish({ "main.js": "one", "platform/a.sh": "one" });
  follow(steps("git clone"));
  assert.equal(read(join(mods, "showcase/main.js")), "one");
  publish({ "main.js": "two", "platform/a.sh": "two", "platform/new/b.sh": "two" });
  follow(steps(" pull"));
  for (const name of ["main.js", "platform/a.sh", "platform/new/b.sh"]) assert.equal(read(join(mods, "showcase", name)), "two", name);
  assert.ok(!existsSync(join(mods, "showcase/showcase")));
});

test("only what is harmless is opened with another program", () => {
  for (const type of KINDS.flatMap(k => k.types.split(" "))) assert.equal(opens(`/a/b.${type}`), !["apk", "aab", "ipa"].includes(type), type);
  for (const name of ["a.json", "a.log", "a.XML"]) assert.ok(opens(`/a/${name}`), name);
  for (const name of ["a.py", "a.sh", "a.command", "a.exe", "a.js", "a.lnk", "a.desktop", "a.jar", "a.png.exe", "Makefile", "run"]) assert.ok(!opens(`/a/${name}`), name);
});

test("Windows: the program is made when it is missing or old, and again when it is gone", async () => {
  const asked: string[] = [], has = { exe: false, old: false };
  const media = windowsMedia("C:/mod", "C:/bin", async (program, args) => {
    asked.push(program.split("/").pop()!);
    if (program === "powershell.exe") { Object.assign(has, { exe: true, old: false }); return { code: 0, stdout: "", stderr: "" }; }
    if (!has.exe) throw new Error("ENOENT");
    return has.old ? { code: 9, stdout: "", stderr: "" } : { code: 0, stdout: args[1], stderr: "" };
  });
  const both = await Promise.all([media(["root"]), media(["scan"])]);
  assert.deepEqual(both.map(r => r.stdout), ["root", "scan"]);
  assert.equal(asked.filter(a => a === "powershell.exe").length, 1);
  for (const change of [{ exe: false }, { old: true }]) {
    asked.length = 0;
    Object.assign(has, change);
    assert.equal((await media(["text"])).stdout, "text");
    assert.deepEqual(asked, ["showcase.exe", "powershell.exe", "showcase.exe"]);
  }
});
