#!/usr/bin/env node
/**
 * Fetch real Crossway HTML for hard chapters and write fixtures under
 * shared/fixtures/esv-html/. Requires ESV_API_KEY in the environment.
 *
 * Example:
 *   ESV_API_KEY="$(npx convex env get ESV_API_KEY)" node scripts/capture-esv-html.mjs
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { esvHtmlUrl } from "../shared/esv-request-url.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, "..", "shared", "fixtures", "esv-html");

const PASSAGES = [
  { slug: "song-of-solomon-1", query: "Song of Solomon 1" },
  { slug: "psalm-119-1-16", query: "Psalm 119:1-16" },
  { slug: "2-samuel-12-15-16", query: "2 Samuel 12:15-16" },
  // Single-chapter book: the ESV API reads "Jude 1" as Jude verse 1, so the
  // whole-book query is the only way to get all 25 verses.
  { slug: "jude", query: "Jude" },
];

async function fetchPassage(apiKey, query) {
  const response = await fetch(esvHtmlUrl(query), {
    headers: { Authorization: `Token ${apiKey}` },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `ESV API error for ${query}: ${response.status} ${response.statusText}\n${body}`,
    );
  }
  return response.json();
}

async function main() {
  const apiKey = process.env.ESV_API_KEY?.trim();
  if (!apiKey) {
    console.error(
      "ESV_API_KEY is required. Example:\n" +
        '  ESV_API_KEY="$(npx convex env get ESV_API_KEY)" node scripts/capture-esv-html.mjs',
    );
    process.exit(1);
  }

  await mkdir(FIXTURES_DIR, { recursive: true });

  for (const { slug, query } of PASSAGES) {
    console.log(`Fetching ${query}…`);
    const payload = await fetchPassage(apiKey, query);
    const outPath = join(FIXTURES_DIR, `${slug}.json`);
    await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    console.log(`Wrote ${outPath}`);
  }

  console.log("Done.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
