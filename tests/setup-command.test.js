// setup.sh, in a home folder of its own.
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MOD, REPO, copy, folder, read, sh, write } from "./helpers.js";

const LINE = '[ -n "$HC_TERMINAL_ID" ] && PATH="$HOME/.config/herdr-app/mods/showcase/bin:$PATH"\n';
const FILES = { "Claude Code": ".claude/settings.json", "Codex": ".codex/hooks.json", "Gemini CLI": ".gemini/settings.json", "Cursor": ".cursor/hooks.json", "GitHub Copilot CLI": ".copilot/hooks/showcase.json" };
const PLUGIN = ".config/opencode/plugins/showcase.js";
const SHELL = ["/bin/zsh", "/usr/bin/zsh", "/bin/bash"].find(existsSync), ZSH = SHELL.endsWith("zsh");
const [RC, LOGIN] = ZSH ? [".zshrc", ".zprofile"] : [".bashrc", ".bash_profile"];

function home(agents = [...Object.values(FILES).map(f => f.split("/")[0]), ".config/opencode"]) {
  const dir = folder(), mod = join(dir, ".config/herdr-app/mods/showcase"), at = name => join(dir, name);
  for (const name of ["setup.sh", "on-read.sh", "opencode.js", "bin/open"]) copy(name, join(mod, name));
  for (const name of agents) mkdirSync(at(name), { recursive: true });
  const run = (...args) => sh(join(mod, "setup.sh"), args, { env: { HOME: dir, SHELL } });
  const good = (...args) => { const r = run(...args); assert.equal(r.code, 0, r.err); assert.equal(r.err, ""); return r.out; };
  return { dir, at, run, good, json: name => JSON.parse(read(at(name))) };
}

test("sets up every agent as the README says", () => {
  const h = home(), readme = read(join(REPO, "README.md"));
  assert.match(h.good("--yes"), /In Codex, enter \/hooks/);
  for (const [agent, file] of Object.entries(FILES)) {
    const [, json] = readme.match(new RegExp(`<summary><b>${agent}</b>[^]*?\`\`\`json\\n([^]*?)\`\`\``));
    assert.deepEqual(h.json(file), JSON.parse(json), agent);
  }
  assert.equal(realpathSync(h.at(PLUGIN)), h.at(".config/herdr-app/mods/showcase/opencode.js"));
  assert.equal(read(h.at(RC)), LINE);
  assert.equal(read(h.at(LOGIN)), LINE);
});

test("only shows the changes until it is told to make them", () => {
  const h = home();
  const out = h.good();
  assert.match(out, /Nothing was changed/);
  assert.match(out, /\+.*mods\/showcase\/bin/);
  for (const file of [...Object.values(FILES), PLUGIN, RC, LOGIN]) assert.ok(!existsSync(h.at(file)), file);
});

test("leaves agents alone that aren't there", () => {
  const h = home([".claude"]);
  h.good("--yes");
  assert.ok(existsSync(h.at(FILES["Claude Code"])));
  for (const name of [".codex", ".gemini", ".cursor", ".copilot", ".config/opencode"]) assert.ok(!existsSync(h.at(name)), name);
});

test("keeps what was there, does nothing twice, and can be taken back", () => {
  const h = home(), mine = { matcher: "*", hooks: [{ type: "command", command: "mine" }] };
  const before = {
    [FILES["Claude Code"]]: { model: "opus", hooks: { Stop: [mine], PostToolUse: [mine] }, big: 1.5, text: "日本 \"q\"" },
    [FILES.Codex]: { hooks: { PostToolUse: [mine] } },
    [FILES.Cursor]: { version: 1, hooks: { postToolUse: [{ command: "mine" }], stop: [{ command: "mine" }] } },
  };
  for (const [file, content] of Object.entries(before)) write(h.at(file), JSON.stringify(content), 0o600);
  write(h.at(RC), "alias a=b"); // no line end
  write(h.at("dotfiles/login"), "# mine\n"); symlinkSync(h.at("dotfiles/login"), h.at(LOGIN));

  h.good("--yes");
  const claude = h.json(FILES["Claude Code"]);
  assert.deepEqual({ ...claude, hooks: { ...claude.hooks, PostToolUse: claude.hooks.PostToolUse.slice(0, 1) } }, before[FILES["Claude Code"]]);
  assert.equal(claude.hooks.PostToolUse.length, 2);
  assert.equal(statSync(h.at(FILES["Claude Code"])).mode & 0o777, 0o600);
  assert.equal(read(h.at(RC)), "alias a=b\n" + LINE);
  assert.ok(lstatSync(h.at(LOGIN)).isSymbolicLink());
  assert.equal(read(h.at("dotfiles/login")), "# mine\n" + LINE);
  const kept = h.at(".config/herdr-app/data/showcase/before-setup"), [first] = readdirSync(kept);
  assert.equal(read(join(kept, first, RC)), "alias a=b");
  assert.equal(readdirSync(join(kept, first)).length, 5);

  const again = h.good("--yes");
  assert.doesNotMatch(again, /Done|^ +[+-]/m);
  assert.equal(readdirSync(kept).length, 1);

  h.good("--remove", "--yes");
  for (const [file, content] of Object.entries(before)) assert.deepEqual(h.json(file), content, file);
  assert.deepEqual(h.json(FILES["Gemini CLI"]), {});
  assert.equal(read(h.at(RC)), "alias a=b\n");
  assert.equal(read(h.at("dotfiles/login")), "# mine\n");
  assert.ok(!existsSync(h.at(PLUGIN)));
  assert.doesNotMatch(h.good("--remove", "--yes"), /Done/);
});

test("sees a setup made in a file that the shell's own file reads", () => {
  const h = home([]);
  write(h.at("more.sh"), LINE);
  for (const file of [RC, LOGIN]) write(h.at(file), '. "$HOME/more.sh"\n');
  assert.doesNotMatch(h.good("--yes"), /Done/);
});

test("doesn't touch a file it can't read", () => {
  const h = home([".claude"]);
  write(h.at(FILES["Claude Code"]), "{ // a comment\n}");
  const r = h.run("--yes");
  assert.equal(r.code, 1);
  assert.match(r.err, /change it by hand/);
  assert.equal(read(h.at(FILES["Claude Code"])), "{ // a comment\n}");
});

test("bash keeps reading .profile", { skip: ZSH && !existsSync("/bin/bash") }, () => {
  const h = home([]);
  write(h.at(".profile"), "# mine\n");
  const r = sh(h.at(".config/herdr-app/mods/showcase/setup.sh"), ["--yes"], { env: { HOME: h.dir, SHELL: "/bin/bash" } });
  assert.equal(r.code, 0, r.err);
  assert.equal(read(h.at(".profile")), "# mine\n" + LINE);
  assert.ok(!existsSync(h.at(".bash_profile")));
});

test("a wrong option changes nothing", () => assert.equal(home().run("--nope").code, 2));
test("the mod comes with it", () => assert.ok(existsSync(join(MOD, "setup.sh"))));
