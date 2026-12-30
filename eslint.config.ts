import js from "@eslint/js";
import ts from "typescript-eslint";

const mod = "herdr-app/mods/showcase";
export default ts.config(
  { ignores: [".types/**", "**/*.d.ts", `${mod}/*.js`] }, // the JavaScript there is made from herdr-app/src
  js.configs.recommended,
  { files: ["**/*.ts"], extends: [ts.configs.recommended] },
  { rules: { "no-empty": ["error", { allowEmptyCatch: true }], eqeqeq: "error", "prefer-const": "error" } },
  // JavaScript for Automation: osascript calls run().
  {
    files: [`${mod}/platform/macos/*.js`],
    languageOptions: { sourceType: "script", globals: { ObjC: "readonly", $: "readonly", Ref: "readonly" } },
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^run$" }] },
  },
  // It reads and writes escape sequences.
  { files: ["herdr-tui/draw.ts"], rules: { "no-control-regex": "off" } },
);
