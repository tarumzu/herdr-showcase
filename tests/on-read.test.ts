// on-read.sh takes the hook input of every agent, and passes on only pictures.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type Env, copy, folder, read, sh, until, write } from "./helpers.ts";

function setup() {
  const dir = folder(), script = copy("on-read.sh", join(dir, "mod/on-read.sh")), log = join(dir, "log");
  write(join(dir, "mod/show.sh"), `printf '%s\\n' "$@" >> '${log}'\n`);
  const picture = write(join(dir, "my work/a b.PNG"), "x");
  const hook = (input: unknown, args: string[] = [], env: Env = { HC_TERMINAL_ID: "t1" }) => {
    const r = sh(script, args, { input: typeof input === "string" ? input : JSON.stringify(input), env });
    assert.deepEqual(r, { code: 0, out: "", err: "" }); // agents take what a hook prints as an answer
  };
  return { dir, log, picture, hook, work: join(dir, "my work") };
}

type Setup = ReturnType<typeof setup>;
const antigravity = (path: string, more?: object) => ({
  hookEventName: "PostToolUse", cwd: "", conversationId: "c1", rootConversationId: "c1", stepIdx: 5, result: "", error: "",
  toolCall: { id: "1", name: "read_file", args: { Path: path } }, ...more,
});
const shown: Record<string, (s: Setup) => object> = {
  "Claude Code": s => ({ tool_name: "Read", cwd: "/", tool_input: { file_path: s.picture } }),
  "Codex, relative to its folder": s => ({ tool_name: "view_image", cwd: s.work, tool_input: { path: "a b.PNG" } }),
  "Antigravity CLI": s => antigravity(s.picture),
  "Antigravity CLI, relative to its folder": s => ({ ...antigravity("my work/a b.PNG"), cwd: s.dir }),
  "Gemini CLI, relative to its folder": s => ({ tool_name: "read_file", cwd: s.dir, tool_input: { file_path: "my work/a b.PNG" } }),
  "Cursor": s => ({ hook_event_name: "postToolUse", tool_name: "Read", cwd: "", tool_input: { file_path: s.picture } }),
  "Copilot CLI": s => ({ toolName: "view", cwd: s.dir, toolArgs: { path: s.picture } }),
  "Copilot CLI, arguments as text": s => ({ toolName: "view", cwd: s.dir, toolArgs: JSON.stringify({ path: s.picture }) }),
  "OpenCode": s => ({ tool_name: "Read", cwd: s.dir, tool_input: { filePath: s.picture } }),
};
for (const [agent, input] of Object.entries(shown)) test(`shows a picture read by ${agent}`, async () => {
  const s = setup();
  s.hook(input(s));
  assert.equal(await until(() => read(s.log)), s.picture + "\n");
});

test("shows a picture given as an argument", async () => {
  const s = setup();
  s.hook("", [s.picture]);
  assert.equal(await until(() => read(s.log)), s.picture + "\n");
});

test("leaves everything else alone", async () => {
  const s = setup(), svg = write(join(s.work, "x.svg"), "x"), code = write(join(s.work, "x.js"), "x");
  const claude = (more?: object) => ({ tool_name: "Read", tool_input: { file_path: s.picture }, ...more });
  s.hook(claude({ agent_id: "a1" })); // a subagent
  s.hook(claude({ tool_name: "Write" }));
  s.hook(claude({ tool_input: { file_path: svg } }));
  s.hook(claude({ tool_input: { file_path: code } }));
  s.hook(claude({ tool_input: { file_path: join(s.work, "missing.png") } }));
  s.hook({ tool_name: "Bash", tool_input: { command: "ls a.png" } });
  s.hook({ tool_name: "view_image", tool_input: ["a.png"] });
  s.hook({ tool_name: "Read" });
  s.hook(antigravity(s.picture, { conversationId: "c2" })); // a subagent
  s.hook(antigravity(s.picture, { toolCall: { name: "write_file", args: { Path: s.picture } } }));
  s.hook(antigravity(s.picture, { toolCall: { name: "read_file" } }));
  s.hook(antigravity(s.picture, { toolCall: "read_file" }));
  s.hook("not JSON");
  s.hook("");
  s.hook(claude(), [], {}); // not in Herdr
  await sleep(700);
  assert.equal(read(s.log), "");
});
