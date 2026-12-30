// Made from herdr-app/src/link.ts in github.com/tarumzu/herdr-showcase by `npm run build`.
// Cmd-click on a picture or sound path in a terminal opens it here.
import { openOverlay } from "herdr";

export function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine) return "pass";
  openOverlay({ mod: "showcase", kind: "dialog", width: 760, height: 0.85, props: { file: link.path } });
  return "handled";
}
