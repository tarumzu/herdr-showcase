// Gets the types of what Herdr's app gives to a mod, for the type check. They aren't kept here: they are Herdr's.
// For a newer version of Herdr, take the commit of its release and the new sums.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COMMIT = "4e6c8b3b3a146925aeae9069d4c06d328c2c44a1"; // v0.1.21
const FILES = {
  "gpui-kit.d.ts": "8e2fc19596b1a76c5a5b31aab6eb3bd10d4d563645eac91d736293e306c6407f",
  "herdr.d.ts": "74f5ee3835161e5d309ab1fc3a64ff82633bbe22ba9fd2c1b87d67280e410b75",
};
const folder = join(import.meta.dirname, "../.types");
const sum = (content: Buffer) => createHash("sha256").update(content).digest("hex");

mkdirSync(folder, { recursive: true });
for (const [name, wanted] of Object.entries(FILES)) {
  const file = join(folder, name);
  if (existsSync(file) && sum(readFileSync(file)) === wanted) continue;
  const answer = await fetch(`https://raw.githubusercontent.com/herdrdev/herdr-app/${COMMIT}/api/released/${name}`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status} ${answer.statusText}`);
  const content = Buffer.from(await answer.arrayBuffer());
  if (sum(content) !== wanted) throw new Error(`${name}: not the file that is expected`);
  writeFileSync(file, content);
}
