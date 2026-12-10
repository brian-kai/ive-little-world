import js from "@eslint/js";
import globals from "globals";

/* Legacy code (pre-motion) keeps its established style: empty catch blocks are
   intentional fallbacks, UMD guards reference `module`/`require`, and unused
   bindings in older tests are reported as warnings only. */
const LEGACY_RELAXED = {
  "no-empty": ["error", { allowEmptyCatch: true }],
  "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
  "no-control-regex": "off"
};

/* The Anime.js motion layer is held to a stricter bar. */
const MOTION_STRICT = {
  "no-unused-vars": ["error", { args: "after-used", caughtErrors: "none", ignoreRestSiblings: true }],
  "no-empty": ["error", { allowEmptyCatch: false }],
  "no-var": "error",
  "prefer-const": "error",
  eqeqeq: ["error", "always", { null: "ignore" }],
  "no-console": ["error", { allow: ["warn"] }],
  "no-implicit-globals": "error",
  "no-shadow": ["error", { builtinGlobals: false }],
  "no-param-reassign": ["error", { props: false }]
};

export default [
  { ignores: ["node_modules/**", ".data/**", "scripts/motion/vendor/**"] },
  js.configs.recommended,
  {
    files: ["scripts/*.js"],
    languageOptions: {
      sourceType: "script",
      ecmaVersion: 2023,
      globals: { ...globals.browser, module: "readonly", require: "readonly" }
    },
    rules: LEGACY_RELAXED
  },
  {
    // concert-data.js declares CONCERT_DATA as a shared classic-script global.
    files: ["scripts/concert-vault.js"],
    languageOptions: { globals: { CONCERT_DATA: "readonly" } }
  },
  {
    files: ["api/**/*.js"],
    languageOptions: { sourceType: "commonjs", ecmaVersion: 2023, globals: { ...globals.node } },
    rules: LEGACY_RELAXED
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { sourceType: "module", ecmaVersion: 2023, globals: { ...globals.node } },
    rules: LEGACY_RELAXED
  },
  {
    files: ["scripts/motion/**/*.js"],
    languageOptions: { sourceType: "module", ecmaVersion: 2023, globals: { ...globals.browser } },
    rules: MOTION_STRICT
  },
  {
    files: ["scripts/motion-preflight.js"],
    languageOptions: { sourceType: "script", ecmaVersion: 2023, globals: { ...globals.browser } },
    rules: { ...MOTION_STRICT, "no-var": "off", "prefer-const": "off", "no-unused-vars": ["error", { caughtErrors: "none" }] }
  },
  {
    files: ["scripts/build-anime-vendor.mjs", "tests/unit/motion-*.test.mjs"],
    languageOptions: { sourceType: "module", ecmaVersion: 2023, globals: { ...globals.node } },
    rules: { ...MOTION_STRICT, "no-console": "off" }
  }
];
