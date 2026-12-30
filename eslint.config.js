import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

const TEST_FILES = ["**/*.test.{ts,tsx}", "src/test/**"];

/** Runtime code in src/ must not pull Convex server helpers into the bundle. */
const NO_CONVEX_SERVER_CODE = {
  group: ["**/convex/lib/**", "**/convex/_generated/server"],
  allowTypeImports: true,
  message:
    "Browser code may only import types from convex/lib. Call Convex functions through `api` instead.",
};

/** src/lib and src/hooks sit below the UI; components depend on them, not the reverse. */
const NO_UI_IMPORTS = {
  group: ["@/components/**", "@/routes/**", "**/components/**", "**/routes/**"],
  message:
    "src/lib and src/hooks must not import from src/components or src/routes. Move the shared piece (often a type) down into src/lib, or move a feature-only hook next to its feature. See docs/ARCHITECTURE.md.",
};

/**
 * Size ratchet. New files stay under 800 code lines. These existing files are
 * capped at their current size: they may shrink but not grow. When one
 * shrinks, lower its cap; raising a cap needs a reason in the PR. Prefer
 * extracting a hook, reducer or sub-component over adding to these.
 */
const MAX_LINES = 800;
const OVERSIZED_FILE_CAPS = {
  "convex/verseMemory.ts": 1136,
  "src/components/memory/packs/pack-detail.tsx": 1264,
  "src/components/notes/editor/inline-verse-editor.tsx": 1035,
  "src/components/routes/memory-today-page.tsx": 925,
  "src/lib/preview-passage-seed.ts": 918,
  "src/lib/memory-scheduler.ts": 819,
};

/**
 * The same ratchet for functions, components and hooks: 300 code lines at most.
 * Each file here is capped at its longest function's current size.
 */
const MAX_FUNCTION_LINES = 300;
const OVERSIZED_FUNCTION_CAPS = {
  "src/components/notes/editor/inline-verse-editor.tsx": 531,
  "src/components/memory/practice/practice-board.tsx": 519,
  "src/components/settings/import-export-section.tsx": 515,
  "src/components/year-in-review/card-web.tsx": 450,
  "src/components/memory/passage/passage-recall-card.tsx": 416,
  "src/components/memory/memorize/memorize-sheet.tsx": 404,
  "src/components/routes/memory-today-page.tsx": 397,
  "src/components/passage/verse-row.tsx": 387,
  "src/components/settings/settings-page.tsx": 386,
  "src/components/notes/note-editor.tsx": 384,
  "src/components/tutorial/tutorial-provider.tsx": 378,
  "src/components/passage/view/passage-group-with-notes.tsx": 370,
  "src/components/passage/hooks/use-chapter-hearts.ts": 350,
  "src/components/memory/passage/learn-session.tsx": 341,
  "src/components/passage/view/verse-row-with-notes.tsx": 324,
  "src/components/memory/practice/practice-card.tsx": 314,
  "src/components/passage/hooks/use-note-editing.ts": 312,
  "src/components/bible/passage-navigator.tsx": 311,
  "src/components/feedback/feedback-fab.tsx": 308,
};

/** Options for `max-lines` and `max-lines-per-function`. */
function codeLines(max) {
  return ["error", { max, skipBlankLines: true, skipComments: true }];
}

export default defineConfig([
  globalIgnores([
    "dist",
    "coverage",
    "convex/_generated",
    "electron-dist",
    // The desktop shell is a standalone package whose types are only present
    // after `pnpm --dir electron install`. `pnpm run desktop:check` lints it.
    "electron",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: "latest",
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.vitest,
      },
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      // A switch over a union with no `default` must handle every member, so
      // adding a member flags each switch that needs a new case.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [NO_CONVEX_SERVER_CODE] },
      ],
    },
  },
  {
    files: ["src/lib/**/*.{ts,tsx}", "src/hooks/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [NO_CONVEX_SERVER_CODE, NO_UI_IMPORTS] },
      ],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: {
      "max-lines": codeLines(MAX_LINES),
      "max-lines-per-function": codeLines(MAX_FUNCTION_LINES),
    },
  },
  ...Object.entries(OVERSIZED_FILE_CAPS).map(([file, cap]) => ({
    files: [file],
    rules: { "max-lines": codeLines(cap) },
  })),
  ...Object.entries(OVERSIZED_FUNCTION_CAPS).map(([file, cap]) => ({
    files: [file],
    rules: { "max-lines-per-function": codeLines(cap) },
  })),
]);
