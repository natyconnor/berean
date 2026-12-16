/**
 * @vitest-environment node
 */
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import tailwindcss from "@tailwindcss/vite";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { findChromeExecutable } from "@/test/find-chrome";
import { VerseRangeOverlayChip } from "./verse-range-overlay-chip";

/**
 * jsdom keeps every space in textContent, but Chrome drops a trailing space
 * at the end of an inline-flex item, so "Philemon " + "5" painted as
 * "Philemon5". This measures the painted gap between book and verse.
 */

const CHROME_SKIP_NOTE =
  "Chrome not found. Set CHROME_PATH to run the verse chip layout test.";

const chromeExecutablePath = findChromeExecutable();

let browser: Browser | undefined;
let layoutCss = "";

beforeAll(async () => {
  if (!chromeExecutablePath) return;

  const server: ViteDevServer = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    plugins: [tailwindcss()],
    optimizeDeps: { noDiscovery: true },
    resolve: {
      alias: {
        "@": path.resolve(process.cwd(), "src"),
      },
    },
  });
  await server.listen();
  try {
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Vite did not bind a TCP port for the layout test");
    }
    const cssRes = await fetch(
      `http://127.0.0.1:${address.port}/src/index.css`,
      { headers: { Accept: "text/css" } },
    );
    if (!cssRes.ok) {
      throw new Error(`CSS compile failed: ${cssRes.status}`);
    }
    layoutCss = await cssRes.text();
  } finally {
    await server.close();
  }

  browser = await chromium.launch({
    executablePath: chromeExecutablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}, 60_000);

afterAll(async () => {
  await browser?.close();
}, 20_000);

interface GapReport {
  bookRight: number;
  verseLeft: number;
}

/** Pixels between the book name's last glyph and the first verse number. */
async function measureBookToVerseGap(
  verseRef: VerseRef,
  bookName: string,
): Promise<GapReport> {
  if (!browser) throw new Error("Chrome is not running");
  const markup = renderToStaticMarkup(
    <TooltipProvider>
      <div id="layout-root">
        <VerseRangeOverlayChip verseRef={verseRef} onNudge={() => undefined} />
      </div>
    </TooltipProvider>,
  );
  const page = await browser.newPage({ viewport: { width: 600, height: 200 } });
  try {
    await page.setContent(
      `<!doctype html><html><head><style>${layoutCss}</style></head><body style="padding:40px">${markup}</body></html>`,
      { waitUntil: "load" },
    );
    await page.evaluate(() => document.fonts.ready);
    return await page.evaluate((name) => {
      const row = document.querySelector("[data-verse-range-chip] > span");
      const prefix = row?.firstChild;
      if (!(prefix instanceof Text) || !prefix.data.startsWith(name)) {
        throw new Error(`missing "${name}" prefix`);
      }
      const verse = row?.querySelector(".tabular-nums");
      const verseText = Array.from(verse?.childNodes ?? []).find(
        (node): node is Text => node instanceof Text,
      );
      if (!verseText) throw new Error("missing verse number");

      const bookRange = document.createRange();
      bookRange.setStart(prefix, 0);
      bookRange.setEnd(prefix, name.length);
      const verseRange = document.createRange();
      verseRange.selectNodeContents(verseText);
      return {
        bookRight: bookRange.getBoundingClientRect().right,
        verseLeft: verseRange.getBoundingClientRect().left,
      };
    }, bookName);
  } finally {
    await page.close();
  }
}

describe("VerseRangeOverlayChip layout", () => {
  it("paints a space between a one-chapter book and its verse", async (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);
    for (const verseRef of [
      { book: "Philemon", chapter: 1, startVerse: 5, endVerse: 5 },
      { book: "Jude", chapter: 1, startVerse: 3, endVerse: 4 },
    ]) {
      const report = await measureBookToVerseGap(verseRef, verseRef.book);
      const json = JSON.stringify({ ...verseRef, ...report });
      expect(report.verseLeft - report.bookRight, json).toBeGreaterThan(2);
    }
  }, 30_000);

  it("paints a space between the book and chapter elsewhere", async (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);
    const verseRef = { book: "John", chapter: 3, startVerse: 16, endVerse: 16 };
    const report = await measureBookToVerseGap(verseRef, "John");
    // "John " then "3:" sits between the book and the verse number.
    expect(report.verseLeft - report.bookRight).toBeGreaterThan(8);
  }, 30_000);
});
