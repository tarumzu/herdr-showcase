import js from "@eslint/js";
import globals from "globals";

const mod = "herdr-app/mods/showcase";
export default [
  { ignores: ["**/*.d.ts"] },
  js.configs.recommended,
  { rules: { "no-empty": ["error", { allowEmptyCatch: true }], eqeqeq: "error", "prefer-const": "error" } },
  // JavaScript for Automation: osascript calls run().
  {
    files: [`${mod}/player.js`, `${mod}/page.js`],
    languageOptions: { sourceType: "script", globals: { ObjC: "readonly", $: "readonly", Ref: "readonly" } },
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^run$" }] },
  },
  { files: [`${mod}/opencode.js`, "herdr-tui/**", "tests/**", "*.js"], languageOptions: { globals: globals.node } },
  // It reads and writes escape sequences.
  { files: ["herdr-tui/draw.js"], rules: { "no-control-regex": "off" } },
];
