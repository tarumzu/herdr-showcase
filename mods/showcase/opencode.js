// A plugin for OpenCode, not a part of the mod: a picture that OpenCode reads in a Herdr terminal is
// shown in Showcase too. It works once it is linked into ~/.config/opencode/plugins (see README.md).
import { spawn } from "node:child_process";
import { homedir } from "node:os";

const script = homedir() + "/.config/herdr-app/mods/showcase/on-read.sh";

function read(tool, input, cwd) {
  if (tool !== "read" || !process.env.HC_TERMINAL_ID) return;
  const child = spawn("sh", [script], { stdio: ["pipe", "ignore", "ignore"], detached: true });
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify({ tool_name: "Read", tool_input: input, cwd }));
  child.unref();
}

export default {
  id: "showcase",
  // OpenCode 1
  server: async ({ directory }) => ({
    "tool.execute.after": async ({ tool, args }) => read(tool, args, directory),
  }),
  // OpenCode 2
  setup: async (ctx) => {
    await ctx.tool.hook("execute.after", (e) => {
      if (e.status === "completed") read(e.tool, e.input, process.cwd());
    });
  },
};
