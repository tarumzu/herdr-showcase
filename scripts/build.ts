// Herdr's app runs only JavaScript. This makes it from herdr-app/src: the same text without its types.
//   node scripts/build.ts           writes it into the mod
//   node scripts/build.ts --check   only says whether that has been done
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripTypeScriptTypes } from "node:module";

const REPO = join(import.meta.dirname, ".."), SRC = join(REPO, "herdr-app/src"), MOD = join(REPO, "herdr-app/mods/showcase");

/** Node.js puts spaces in the place of the types, so what it took out is known by its position. */
function javascript(name: string): string {
  const source = readFileSync(join(SRC, name), "utf8").replaceAll("\r\n", "\n"), stripped = stripTypeScriptTypes(source);
  if (stripped.length !== source.length) throw new Error(`${name}: the types can't be told from the rest`);
  const typed = (i: number) => stripped[i] !== source[i] && !stripped[i]!.trim();
  const lines: string[] = [];
  let at = 0;
  for (const old of source.split("\n")) {
    let line = "", types = false;
    for (let i = at; i < at + old.length; i++) {
      if (!typed(i)) { line += stripped[i]; continue; }
      types = true;
      while (i + 1 < at + old.length && (typed(i + 1) || !source[i + 1]!.trim())) i++; // to the end of the type, and the space after it
      if (!source[i]!.trim() && !/\s$/.test(line)) line += " ";
      else if (/^[,;)\]]/.test(stripped.slice(i + 1))) line = line.trimEnd();
    }
    at += old.length + 1;
    if (!types) { if (line || !/^$|\{$/.test(lines.at(-1) ?? "")) lines.push(line); continue; }
    if (line.trim() && !/^\s*\/\//.test(line)) { lines.push(line.trimEnd()); continue; }
    while (/^\s*(\/\/|\/\*\*|\*)/.test(lines.at(-1) ?? "")) lines.pop(); // it held only types: it goes, and what was said about it
  }
  const code = lines.join("\n").replace(/^((?:import|export) .* from "\.[^"]*)\.ts";$/gm, '$1.js";');
  return `// Made from herdr-app/src/${name} in github.com/tarumzu/herdr-showcase by \`npm run build\`.\n${code}`;
}

const stale: string[] = [];
for (const name of readdirSync(SRC).filter(f => f.endsWith(".ts"))) {
  const file = join(MOD, name.replace(/\.ts$/, ".js")), code = javascript(name);
  let now: string | null = null;
  try { now = readFileSync(file, "utf8").replaceAll("\r\n", "\n"); } catch { /* not made yet */ }
  if (now === code) continue;
  stale.push(name);
  if (!process.argv.includes("--check")) writeFileSync(file, code);
}
if (process.argv.includes("--check") && stale.length) {
  console.error(`Run \`npm run build\`: ${stale.join(", ")} changed since the JavaScript was made`);
  process.exit(1);
}
