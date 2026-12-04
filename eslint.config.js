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
  "src/components/memory/practice/practice-board.tsx": 2431,
  "src/components/passage/hooks/use-passage-notes-ui-state.ts": 1425,
  "convex/seed.ts": 1901,
  "src/components/memory/passage/passage-session.tsx": 1644,
  "convex/verseMemory.ts": 1578,
  "src/components/memory/packs/pack-detail.tsx": 1543,
  "shared/memory-presets.ts": 1343,
  "src/components/notes/editor/inline-verse-editor.tsx": 1307,
  "convex/packs.ts": 1010,
  "src/components/routes/memory-today-page.tsx": 987,
  "src/lib/preview-passage-seed.ts": 987,
  "src/components/passage/passage-view-body.tsx": 957,
  "src/components/passage/verse-row.tsx": 883,
  "src/components/settings/import-export-section.tsx": 828,
  "src/lib/memory-scheduler.ts": 816,
};

function maxLinesRule(max) {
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
    rules: { "max-lines": maxLinesRule(MAX_LINES) },
  },
  ...Object.entries(OVERSIZED_FILE_CAPS).map(([file, cap]) => ({
    files: [file],
    rules: { "max-lines": maxLinesRule(cap) },
  })),
]);
