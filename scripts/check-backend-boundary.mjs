#!/usr/bin/env node
/**
 * Backend boundary check (part of `pnpm run lint`).
 *
 * Convex functions import pure modules from `src/lib` and `shared/`, so that
 * code runs on the server too. This walks every runtime import reachable from
 * `convex/` and `shared/` and fails when that code:
 *
 *   - imports React or another browser UI package,
 *   - imports from `src/components`, `src/hooks` or `src/routes`,
 *   - is a `.tsx` file, or
 *   - uses a browser global (window, document, localStorage, ...).
 *
 * Type-only imports are skipped: they never run. Each failure names the
 * import chain that pulled the file in, so you can tell whether to move the
 * browser code out of the module or stop importing it from the server.
 * See docs/ARCHITECTURE.md ("What runs where").
 *
 *   node scripts/check-backend-boundary.mjs --list   # also print the src/ files that run on the server
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const FORBIDDEN_PACKAGES = [
  /^react($|\/)/,
  /^react-dom($|\/)/,
  /^react-/,
  /^convex\/react$/,
  /^convex-helpers\/react/,
  /^@tanstack\/react-/,
  /^framer-motion$/,
  /^lucide-react$/,
  /^radix-ui$/,
  /^sonner$/,
  /^cmdk$/,
  /^html-to-image$/,
];
const FORBIDDEN_DIRS = ["src/components/", "src/hooks/", "src/routes/"];
const BROWSER_GLOBALS = new Set([
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
]);

function rel(file) {
  return path.relative(root, file).split(path.sep).join("/");
}

function listSeeds(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "_generated" || entry.name === "fixtures") continue;
      out.push(...listSeeds(full));
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !/\.test\.tsx?$/.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(root, "src", spec.slice(2));
  else if (spec.startsWith("."))
    base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  return (
    candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null
  );
}

function isTypeOnlyImport(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return false; // side-effect import runs
    if (clause.isTypeOnly) return true;
    if (clause.name) return false;
    const bindings = clause.namedBindings;
    if (!bindings || ts.isNamespaceImport(bindings)) return false;
    return (
      bindings.elements.length > 0 &&
      bindings.elements.every((el) => el.isTypeOnly)
    );
  }
  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return true;
    const clause = node.exportClause;
    return (
      !!clause &&
      ts.isNamedExports(clause) &&
      clause.elements.length > 0 &&
      clause.elements.every((el) => el.isTypeOnly)
    );
  }
  return false;
}

function insideType(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isTypeNode(n)) return true;
    if (ts.isStatement(n) || ts.isSourceFile(n)) return false;
  }
  return false;
}

function isGlobalReference(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
    return false;
  }
  if (
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isVariableDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isBindingElement(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isImportSpecifier(parent) ||
      ts.isExportSpecifier(parent)) &&
    parent.name === node
  ) {
    return false;
  }
  if (ts.isQualifiedName(parent)) return false;
  return !insideType(node);
}

function scan(file) {
  const text = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const imports = [];
  const globals = [];
  const lineOf = (node) =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !isTypeOnlyImport(node)
    ) {
      imports.push({ spec: node.moduleSpecifier.text, line: lineOf(node) });
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      imports.push({ spec: node.arguments[0].text, line: lineOf(node) });
    } else if (
      ts.isIdentifier(node) &&
      BROWSER_GLOBALS.has(node.text) &&
      isGlobalReference(node)
    ) {
      globals.push({ name: node.text, line: lineOf(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { imports, globals };
}

const seeds = [
  ...listSeeds(path.join(root, "convex")),
  ...listSeeds(path.join(root, "shared")),
];
const reachedFrom = new Map(seeds.map((file) => [file, null]));
const queue = [...seeds];
const problems = [];

function chain(file) {
  const steps = [];
  for (let f = file; f; f = reachedFrom.get(f)) steps.unshift(rel(f));
  return steps.join(" -> ");
}

while (queue.length > 0) {
  const file = queue.shift();
  const where = (line) => `${rel(file)}:${line}`;
  if (file.endsWith(".tsx")) {
    problems.push(
      `${rel(file)}: .tsx file in server code\n    via ${chain(file)}`,
    );
  }
  const { imports, globals } = scan(file);
  for (const { spec, line } of imports) {
    if (FORBIDDEN_PACKAGES.some((re) => re.test(spec))) {
      problems.push(
        `${where(line)}: imports "${spec}", a browser UI package\n    via ${chain(file)}`,
      );
      continue;
    }
    const target = resolveImport(file, spec);
    if (!target) continue;
    const targetRel = rel(target);
    if (FORBIDDEN_DIRS.some((dir) => targetRel.startsWith(dir))) {
      problems.push(
        `${where(line)}: imports ${targetRel}, which is UI code\n    via ${chain(file)}`,
      );
      continue;
    }
    if (!reachedFrom.has(target)) {
      reachedFrom.set(target, file);
      queue.push(target);
    }
  }
  for (const { name, line } of globals) {
    problems.push(
      `${where(line)}: uses the browser global \`${name}\`\n    via ${chain(file)}`,
    );
  }
}

if (problems.length > 0) {
  console.error(
    `Backend boundary check failed: code that convex/ or shared/ imports must run without a browser.\n`,
  );
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(
    `\nMove the browser-only part into a module the server doesn't import, or import it with \`import type\` if only types are needed.`,
  );
  process.exit(1);
}

const srcFiles = [...reachedFrom.keys()]
  .map(rel)
  .filter((f) => f.startsWith("src/"))
  .sort();
const srcCount = srcFiles.length;
if (process.argv.includes("--list")) {
  console.log(srcFiles.join("\n"));
}
console.log(
  `Backend boundary OK: ${reachedFrom.size} files reachable from convex/ and shared/ (${srcCount} in src/).`,
);
