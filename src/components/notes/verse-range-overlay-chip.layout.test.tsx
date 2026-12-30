/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { setUpLayoutBrowser } from "@/test/layout-browser";
import { VerseRangeOverlayChip } from "./verse-range-overlay-chip";

/**
 * jsdom keeps every space in textContent, but Chrome drops a trailing space
 * at the end of an inline-flex item, so "Philemon " + "5" painted as
 * "Philemon5". This measures the painted gap between book and verse.
 */

const layout = setUpLayoutBrowser();

interface GapReport {
  bookRight: number;
  verseLeft: number;
}

/** Pixels between the book name's last glyph and the first verse number. */
async function measureBookToVerseGap(
  verseRef: VerseRef,
  bookName: string,
): Promise<GapReport> {
  const markup = renderToStaticMarkup(
    <TooltipProvider>
      <div id="layout-root">
        <VerseRangeOverlayChip verseRef={verseRef} onNudge={() => undefined} />
      </div>
    </TooltipProvider>,
  );
  const page = await layout.openPage({
    viewport: { width: 600, height: 200 },
    stylesheets: ["src/index.css"],
    body: markup,
    bodyStyle: "padding:40px",
  });
  try {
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

describe.skipIf(!layout.chromeFound)("VerseRangeOverlayChip layout", () => {
  it("paints a space between a one-chapter book and its verse", async () => {
    for (const verseRef of [
      { book: "Philemon", chapter: 1, startVerse: 5, endVerse: 5 },
      { book: "Jude", chapter: 1, startVerse: 3, endVerse: 4 },
    ]) {
      const report = await measureBookToVerseGap(verseRef, verseRef.book);
      const json = JSON.stringify({ ...verseRef, ...report });
      expect(report.verseLeft - report.bookRight, json).toBeGreaterThan(2);
    }
  }, 30_000);

  it("paints a space between the book and chapter elsewhere", async () => {
    const verseRef = { book: "John", chapter: 3, startVerse: 16, endVerse: 16 };
    const report = await measureBookToVerseGap(verseRef, "John");
    // "John " then "3:" sits between the book and the verse number.
    expect(report.verseLeft - report.bookRight).toBeGreaterThan(8);
  }, 30_000);
});
