// What people copy from the README, the plugin for OpenCode, and the wording in both languages.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { MOD, REPO, WINDOWS, copy, folder, read, until, write } from "./helpers.js";

const readme = read(join(REPO, "README.md")), INSTALLED = "~/.config/herdr-app/mods/showcase/";
const part = agent => {
  const found = readme.match(new RegExp(`<summary><b>${agent}</b>[^]*?\`\`\`\\w+\\n([^]*?)\`\`\``));
  assert.ok(found, `no part for ${agent}`);
  return found[1];
};

const command = `sh ${INSTALLED}on-read.sh`;
const group = config => { assert.equal(config.length, 1); assert.deepEqual(config[0].hooks, [{ type: "command", command }]); return config[0].matcher; };
const hooks = {
  "Claude Code": c => group(c.hooks.PostToolUse),
  "Codex": c => group(c.hooks.PostToolUse),
  "Gemini CLI": c => group(c.hooks.AfterTool),
  "Cursor": c => { const [h] = c.hooks.postToolUse; assert.equal(h.command, command); return h.matcher; },
  "GitHub Copilot CLI": c => { const [h] = c.hooks.postToolUse; assert.equal(h.bash, command); return h.matcher; },
};
for (const [agent, tool] of Object.entries(hooks)) test(`README: the hook for ${agent} names a tool that on-read.sh knows`, () => {
  const [, known] = read(join(MOD, "on-read.sh")).match(/IN\((.*?)\)/);
  assert.ok(JSON.parse(`[${known}]`).includes(tool(JSON.parse(part(agent)))));
});

test("README: every file it points to exists", () => {
  const paths = [...readme.matchAll(/(?:~|\$HOME)\/\.config\/herdr-app\/mods\/showcase\/([\w./-]*\w)/g)].map(m => join(MOD, m[1]));
  const links = [...readme.matchAll(/\]\(([\w./-]+)\)/g)].map(m => join(REPO, m[1]));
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
  const { default: plugin } = await import(pathToFileURL(copy("opencode.js", join(home, "showcase.js"))));
  const lines = () => read(log).split("\n").filter(Boolean).map(l => JSON.parse(l));

  const v1 = (await plugin.server({ directory: "/work" }))["tool.execute.after"];
  await v1({ tool: "bash", args: { command: "ls" } }, {});
  await v1({ tool: "read", args: { filePath: "a.png" } }, {});
  assert.ok(await until(() => lines().length === 1));
  assert.deepEqual(lines()[0], { tool_name: "Read", tool_input: { filePath: "a.png" }, cwd: "/work" });

  let v2;
  await plugin.setup({ tool: { hook: async (name, f) => { assert.equal(name, "execute.after"); v2 = f; } } });
  v2({ tool: "read", status: "error", input: { path: "b.png" } });
  v2({ tool: "read", status: "completed", input: { path: "c.png" } });
  assert.ok(await until(() => lines().length === 2));
  assert.deepEqual(lines()[1].tool_input, { path: "c.png" });
});

test("English and Japanese have the same wording", () => {
  const [, source] = read(join(MOD, "common.js")).match(/^export const WORDS = (\{[^]*?^\});/m);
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

test("README: what it says for Windows names what is made there", () => {
  const [, command] = readme.match(/^(C:\/Users\/you\/\S+ on-read)$/m), exe = "/.config/herdr-app/data/showcase/bin/showcase.exe";
  assert.equal(command, `C:/Users/you${exe} on-read`);
  assert.ok(read(join(MOD, "opencode.js")).includes("/data/showcase/bin/showcase.exe"));
  assert.ok(readme.includes(`C:/Users/you${exe} show <file>`));
  const known = [...read(join(MOD, "platform/windows/showcase.cs")).matchAll(/^ {6}case "([\w-]+)":/gm)].map(m => m[1]);
  const asked = [...`${read(join(MOD, "main.js"))}${read(join(REPO, "herdr-tui/showcase.js"))}`.matchAll(/\bmedia\("(\w+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(asked)].filter(c => !known.includes(c)), []);
});
