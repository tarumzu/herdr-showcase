// A plugin for OpenCode, not a part of the mod: a picture that OpenCode reads in a Herdr terminal is
// shown in Showcase too. It works once it is linked or copied into ~/.config/opencode/plugins (see README.md).
import { spawn } from "node:child_process";
import { homedir } from "node:os";

const home = homedir() + "/.config/herdr-app";
const [program, ...args] = process.platform === "win32" ? [home + "/data/showcase/bin/showcase.exe", "on-read"] : ["sh", home + "/mods/showcase/on-read.sh"];

function read(tool: string, input: unknown, cwd: string) {
  if (tool !== "read" || !process.env.HC_TERMINAL_ID) return;
  const child = spawn(program, args, { stdio: ["pipe", "ignore", "ignore"], detached: true, windowsHide: true });
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify({ tool_name: "Read", tool_input: input, cwd }));
  child.unref();
}

// Only what is used here of what OpenCode gives.
type One = { directory: string };
type After = { status: string; tool: string; input: unknown };
type Two = { tool: { hook(name: string, call: (e: After) => void): Promise<unknown> } };

export default {
  id: "showcase",
  // OpenCode 1
  server: async ({ directory }: One) => ({
    "tool.execute.after": async ({ tool, args }: { tool: string; args: unknown }) => read(tool, args, directory),
  }),
  // OpenCode 2
  setup: async (ctx: Two) => {
    await ctx.tool.hook("execute.after", (e) => {
      if (e.status === "completed") read(e.tool, e.input, process.cwd());
    });
  },
};
