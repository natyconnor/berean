#!/usr/bin/env node
/**
 * ESLint for the files a change can affect (part of `pnpm run lint`).
 *
 * ESLint's own `--cache` looks only at the linted file. Our rules use types, so
 * adding a member to a union can break a switch in a file nobody touched, and
 * that cache would miss it. Here a file is skipped only when it had no errors
 * before and neither it nor anything it imports, directly or indirectly, has
 * changed. A change to the lint or TypeScript config, the lockfile, the Node
 * version or a file with global types lints everything again.
 *
 * CI always lints everything.
 *
 *   node scripts/lint-affected.mjs --all   # ignore earlier results
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const resultsFile = path.join(root, "node_modules/.cache/lint-affected.json");
const lintAll = process.argv.includes("--all") || Boolean(process.env.CI);

const SOURCE_FILE = /\.(ts|tsx|js|mjs|cjs)$/;
const CONFIG_FILE =
  /(^|\/)(tsconfig[^/]*\.json|eslint\.config\.js|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/;
const GLOBAL_TYPES = /\bdeclare\s+(global|module|namespace)\b/;
const RESOLVE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".d.ts",
  ".js",
  "/index.ts",
  "/index.tsx",
];

const sha = (text) => createHash("sha1").update(text).digest("hex");

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
)
  .split("\0")
  .filter((file) => file && fs.existsSync(path.join(root, file)));
const known = new Set(files);

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

/** The repo file an import points at, or null for a package. */
function resolveImport(fromFile, specifier) {
  // Mirrors `paths` in tsconfig.app.json: "@/*" is src/, and "*" is the root.
  let base;
  if (specifier.startsWith("@/")) base = `src/${specifier.slice(2)}`;
  else if (specifier.startsWith("."))
    base = path.posix.join(path.posix.dirname(fromFile), specifier);
  else base = specifier;
  const match = RESOLVE_SUFFIXES.find((suffix) => known.has(base + suffix));
  return match === undefined ? null : base + match;
}

const contentHash = new Map();
const importsOf = new Map();
const setup = [process.version, sha(read("scripts/lint-affected.mjs"))];

for (const file of files) {
  if (CONFIG_FILE.test(file)) setup.push(file, sha(read(file)));
  if (!SOURCE_FILE.test(file)) continue;
  const text = read(file);
  contentHash.set(file, sha(text));
  if (GLOBAL_TYPES.test(text)) setup.push(file, contentHash.get(file));
  const imports = new Set();
  for (const { fileName } of ts.preProcessFile(text, true, true)
    .importedFiles) {
    const target = resolveImport(file, fileName);
    if (target) imports.add(target);
  }
  importsOf.set(file, imports);
}

/** A hash of a file and everything it imports, directly or indirectly. */
function reachHash(file) {
  const reached = new Set([file]);
  for (const current of reached) {
    for (const next of importsOf.get(current) ?? []) reached.add(next);
  }
  const parts = [...reached].sort().map((name) => {
    return `${name}:${contentHash.get(name) ?? sha(read(name))}`;
  });
  return sha(parts.join("\n"));
}

/** Earlier passes by file: `{ hash, warnings }`, where `warnings` is optional. */
function loadPasses(setupHash) {
  if (lintAll) return {};
  try {
    const saved = JSON.parse(fs.readFileSync(resultsFile, "utf8"));
    return saved.setup === setupHash ? saved.passes : {};
  } catch {
    return {}; // No results yet, or an unreadable file: lint everything.
  }
}

const setupHash = sha(setup.join("\n"));
const earlierPasses = loadPasses(setupHash);
const eslint = new ESLint({ cwd: root });

const passes = {};
const toLint = new Map();
for (const file of contentHash.keys()) {
  if (await eslint.isPathIgnored(path.join(root, file))) continue;
  const hash = reachHash(file);
  if (earlierPasses[file]?.hash === hash) passes[file] = earlierPasses[file];
  else toLint.set(file, hash);
}

const skipped = Object.values(passes);
const total = toLint.size + skipped.length;
console.log(`ESLint: checking ${toLint.size} of ${total} files.`);

const results =
  toLint.size > 0 ? await eslint.lintFiles([...toLint.keys()]) : [];
for (const result of results) {
  if (result.errorCount > 0) continue;
  const file = path.relative(root, result.filePath).split(path.sep).join("/");
  passes[file] = { hash: toLint.get(file) };
  // Kept so a skipped file still shows its warnings.
  if (result.messages.length > 0) {
    passes[file].warnings = { ...result, source: undefined };
  }
}
for (const { warnings } of skipped) if (warnings) results.push(warnings);

fs.mkdirSync(path.dirname(resultsFile), { recursive: true });
// Written to one side and renamed, so a parallel run never reads half a file.
const partFile = `${resultsFile}.${process.pid}`;
fs.writeFileSync(partFile, JSON.stringify({ setup: setupHash, passes }));
fs.renameSync(partFile, resultsFile);

const formatter = await eslint.loadFormatter("stylish");
const report = await formatter.format(results);
if (report) console.log(report);
if (results.some((result) => result.errorCount > 0)) process.exit(1);
