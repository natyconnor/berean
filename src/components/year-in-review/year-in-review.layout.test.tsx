/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildYearInReviewPreviewSeed } from "@/lib/preview-year-in-review-seed";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { verseKey, type YearInReviewInput } from "@/lib/year-in-review/types";
import { setUpLayoutBrowser } from "@/test/layout-browser";
import { STILL_STAGE } from "@/test/still-stage";
import { PageCard } from "./cards-ink";
import { CARD_COMPONENTS } from "./card-registry";
import { StageContext, type ChapterLoad } from "./stage-api";

/**
 * jsdom doesn't apply these layout rules, so this loads the real CSS in
 * headless Chrome and checks the fullscreen shell at desktop and phone sizes.
 */

const layout = setUpLayoutBrowser();

const SHELL_CSS = "src/components/year-in-review/year-in-review.css";
const CARDS_CSS = "src/components/year-in-review/year-in-review-cards.css";

const MARKUP = `
<div class="year-in-review sample">
  <main>
    <div class="frame has-switcher">
      <div class="prog" aria-hidden><i class="on"></i></div>
      <button type="button" class="close" aria-label="Close Year in Review" title="Close"></button>
      <div class="host">
        <div class="card t-candle"></div>
      </div>
      <nav class="seg" aria-label="Sample profile">
        <a>Everything</a><a>Small counts</a><a>Notes only</a><a>Memory only</a>
      </nav>
    </div>
  </main>
</div>
`;

async function measure(width: number, height: number) {
  const page = await layout.openPage({
    viewport: { width, height },
    stylesheets: [SHELL_CSS],
    body: MARKUP,
  });
  const report = await page.evaluate(() => {
    const root = document.querySelector(".year-in-review");
    const frame = document.querySelector(".frame");
    const card = document.querySelector(".card");
    const host = document.querySelector(".host");
    const close = document.querySelector(".close");
    const seg = document.querySelector(".seg");
    const link = seg?.querySelector("a");
    if (
      !(root instanceof HTMLElement) ||
      !(frame instanceof HTMLElement) ||
      !(card instanceof HTMLElement) ||
      !(host instanceof HTMLElement) ||
      !(close instanceof HTMLElement) ||
      !(seg instanceof HTMLElement) ||
      !(link instanceof HTMLElement)
    ) {
      throw new Error("missing fullscreen shell");
    }
    const rs = getComputedStyle(root);
    const fs = getComputedStyle(frame);
    const cs = getComputedStyle(card);
    const hs = getComputedStyle(host);
    const xs = getComputedStyle(close);
    const ss = getComputedStyle(seg);
    return {
      root: {
        position: rs.position,
        overflow: rs.overflow,
        zIndex: rs.zIndex,
        background: rs.backgroundColor,
        width: Math.round(root.getBoundingClientRect().width),
        height: Math.round(root.getBoundingClientRect().height),
      },
      frame: {
        position: fs.position,
        radius: fs.borderRadius,
        shadow: fs.boxShadow,
        width: Math.round(frame.getBoundingClientRect().width),
        height: Math.round(frame.getBoundingClientRect().height),
      },
      card: {
        position: cs.position,
        minHeight: cs.minHeight,
      },
      host: { position: hs.position },
      close: {
        width: Math.round(close.getBoundingClientRect().width),
        height: Math.round(close.getBoundingClientRect().height),
        radius: xs.borderRadius,
      },
      seg: {
        wrap: ss.flexWrap,
        whiteSpace: ss.whiteSpace,
        overflowX: ss.overflowX,
        maxWidth: ss.maxWidth,
        overflow: Math.round(
          seg.getBoundingClientRect().right - window.innerWidth,
        ),
        scroll: seg.scrollWidth - seg.clientWidth,
        fontSize: getComputedStyle(link).fontSize,
      },
    };
  });
  await page.close();
  return report;
}

const SAMPLE_MODEL = buildYearInReview(buildSampleInput("full", 2026));

function switcherSlideMarkup(
  cardId: "home" | "page" | "word" | "line",
): string {
  const Comp = CARD_COMPONENTS[cardId];
  const inner = renderToStaticMarkup(
    <StageContext.Provider value={STILL_STAGE}>
      <Comp model={SAMPLE_MODEL} />
    </StageContext.Provider>,
  );
  return `
<div class="year-in-review sample">
  <main>
    <div class="frame has-switcher">
      <div class="prog" aria-hidden><i class="on"></i></div>
      <button type="button" class="close" aria-label="Close Year in Review" title="Close"></button>
      <div class="host">
        <div class="card t-candle" data-card="${cardId}">${inner}</div>
      </div>
      <nav class="seg" aria-label="Sample profile">
        <a>Everything</a><a>Small counts</a><a>Notes only</a><a>Memory only</a>
      </nav>
    </div>
  </main>
</div>`;
}

function lastContentSelector(cardId: string): string {
  if (cardId === "home")
    return ".ranks .rank:last-child .rows > div:last-child";
  if (cardId === "page") return ".sheet";
  if (cardId === "word") return ".lane:last-child li:last-child";
  return ".opt:last-child";
}

async function measurePillClearance(cardId: "home" | "page" | "word" | "line") {
  const page = await layout.openPage({
    viewport: { width: 390, height: 844 },
    stylesheets: [SHELL_CSS, CARDS_CSS],
    body: switcherSlideMarkup(cardId),
  });
  const selector = lastContentSelector(cardId);
  const report = await page.evaluate(async (lastSel) => {
    const card = document.querySelector(".card");
    const pill = document.querySelector(".seg");
    const last = document.querySelector(lastSel);
    if (
      !(card instanceof HTMLElement) ||
      !(pill instanceof HTMLElement) ||
      !(last instanceof HTMLElement)
    ) {
      throw new Error("missing slide, pill, or last content");
    }
    card.scrollTop = card.scrollHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const lastBox = last.getBoundingClientRect();
    const pillBox = pill.getBoundingClientRect();
    return {
      lastBottom: lastBox.bottom,
      pillTop: pillBox.top,
      cardScroll: card.scrollHeight - card.clientHeight,
    };
  }, selector);
  await page.close();
  return report;
}

/** How far each ranking bar on the home slide sits outside its own row. */
async function measureRankingBars(width: number, height: number) {
  const page = await layout.openPage({
    viewport: { width, height },
    stylesheets: [SHELL_CSS, CARDS_CSS],
    body: switcherSlideMarkup("home"),
  });
  const overflows = await page.evaluate(() =>
    [...document.querySelectorAll(".rank .rows > div")].map((row) => {
      const bar = row.querySelector("i");
      if (!bar) throw new Error("missing ranking bar");
      const rowBox = row.getBoundingClientRect();
      const barBox = bar.getBoundingClientRect();
      return Math.max(rowBox.top - barBox.top, barBox.bottom - rowBox.bottom);
    }),
  );
  await page.close();
  return overflows;
}

describe.skipIf(!layout.chromeFound)("Year in Review fullscreen shell", () => {
  it("fills a 1280×800 window with a square-cornered frame and a 44×44 ×", async () => {
    const report = await measure(1280, 800);
    expect(report.root.position).toBe("fixed");
    expect(report.root.overflow).toBe("hidden");
    expect(report.root.zIndex).toBe("60");
    expect(report.root.width).toBe(1280);
    expect(report.root.height).toBe(800);
    expect(report.frame.position).toBe("absolute");
    expect(report.frame.radius).toBe("0px");
    expect(report.frame.shadow).toBe("none");
    expect(report.frame.width).toBe(1280);
    expect(report.frame.height).toBe(800);
    expect(report.card.position).toBe("absolute");
    expect(report.host.position).toBe("absolute");
    expect(report.close.width).toBe(44);
    expect(report.close.height).toBe(44);
    expect(report.close.radius).toBe("9999px");
  });

  it("keeps the slide as the scroll area at 390×844, with a single-row sample pill", async () => {
    const report = await measure(390, 844);
    expect(report.card.position).toBe("absolute");
    expect(report.host.position).toBe("absolute");
    expect(report.card.minHeight).not.toBe("780px");
    expect(report.frame.height).toBe(844);
    expect(report.seg.wrap).toBe("nowrap");
    expect(report.seg.whiteSpace).toBe("nowrap");
    expect(report.seg.overflowX).toBe("auto");
    expect(report.seg.maxWidth).toBe("366px");
    expect(report.seg.fontSize).toBe("12px");
    expect(report.seg.overflow).toBeLessThanOrEqual(0);
    expect(report.seg.scroll).toBeLessThanOrEqual(0);
  });

  it("keeps each top chapter and book bar in its own row at 1280×800", async () => {
    const overflows = await measureRankingBars(1280, 800);
    expect(overflows.length).toBeGreaterThan(0);
    for (const overflow of overflows) expect(overflow).toBeLessThanOrEqual(1);
  });

  it.each(["home", "page", "word", "line"] as const)(
    "scrolls %s content above the sample pill at 390×844",
    async (cardId) => {
      const report = await measurePillClearance(cardId);
      expect(report.lastBottom).toBeLessThanOrEqual(report.pillTop);
    },
  );

  it.each([
    [1280, 800],
    [390, 844],
  ] as const)(
    "gives Most-marked page placeholder bars a real width at %i×%i",
    async (width, height) => {
      const report = await measurePagePlaceholder(width, height);
      expect(report.count).toBe(6);
      expect(report.still).toBe(true);
      for (const bar of report.bars) {
        expect(bar.height).toBeGreaterThan(0);
        expect(bar.width).toBeGreaterThan(0);
        expect(bar.animationName).toBe("none");
      }
      expect(report.bars[0]?.width).toBeGreaterThan(40);
      expect(report.bars[0]?.width ?? 0).toBeGreaterThan(
        report.bars[2]?.width ?? 0,
      );
    },
  );

  it.each([
    ["psalm23", 1280, 800],
    ["psalm23", 390, 844],
    ["john3", 1280, 800],
    ["john3", 390, 844],
  ] as const)(
    "sizes the %s Most-marked page sheet to the chapter and keeps loading/failed within a line of loaded at %i×%i",
    async (chapter, width, height) => {
      const loading = await measurePageSheet(chapter, "loading", width, height);
      const failed = await measurePageSheet(chapter, "failed", width, height);
      const loaded = await measurePageSheet(chapter, "loaded", width, height);
      expect(loaded.alignItems).toBe("center");
      expect(loading.fontFamily).toMatch(/Newsreader/);
      expect(loaded.fontFamily).toMatch(/Newsreader/);
      expect(failed.fontFamily).toMatch(/Newsreader/);
      expect(Number.parseFloat(loading.fontSize)).toBeGreaterThanOrEqual(16);
      expect(Number.parseFloat(failed.fontSize)).toBeGreaterThanOrEqual(16);
      expect(
        Math.abs(
          Number.parseFloat(loading.fontSize) -
            Number.parseFloat(loaded.fontSize),
        ),
      ).toBeLessThanOrEqual(3);
      expect(
        Math.abs(
          Number.parseFloat(failed.fontSize) -
            Number.parseFloat(loaded.fontSize),
        ),
      ).toBeLessThanOrEqual(3);
      expect(loading.overflow).toBeLessThanOrEqual(1);
      expect(failed.overflow).toBeLessThanOrEqual(1);
      if (width <= 700) {
        expect(loading.maxWidth700).toBe(true);
        expect(loaded.maxWidth700).toBe(true);
        expect(loading.minWidth701).toBe(false);
        expect(loading.phMarginBottom).toBe("0px");
        expect(failed.phMarginBottom).toBe("0px");
      } else {
        expect(loading.maxWidth700).toBe(false);
        expect(loading.minWidth701).toBe(true);
      }
      if (width >= 700) {
        expect(loaded.height).toBeLessThan(loaded.visHeight - 40);
      }
      expect(Math.abs(loading.height - loaded.height)).toBeLessThanOrEqual(
        PAGE_SHEET_LINE,
      );
      expect(Math.abs(failed.height - loaded.height)).toBeLessThanOrEqual(
        PAGE_SHEET_LINE,
      );
      expect(Math.abs(loading.y - loaded.y)).toBeLessThanOrEqual(
        PAGE_SHEET_LINE,
      );
      expect(Math.abs(failed.y - loaded.y)).toBeLessThanOrEqual(
        PAGE_SHEET_LINE,
      );
      expect(failed.failGap).not.toBeNull();
      expect(failed.failGap ?? -1).toBeGreaterThanOrEqual(0);
    },
  );
});

type PageSheetChapter = "psalm23" | "john3";
type PageSheetState = "loading" | "failed" | "loaded";

type PageSheetBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  visHeight: number;
  alignItems: string;
  failGap: number | null;
  fontSize: string;
  fontFamily: string;
  maxWidth700: boolean;
  minWidth701: boolean;
  phMarginBottom: string;
  overflow: number;
};

/** One line of the page sheet at 19px / 1.65. */
const PAGE_SHEET_LINE = 32;

const YIR_FONTS =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&display=swap";

/**
 * ESV John 3:14–20, the window the live slide shows. Same translation as the
 * preview; no live ESV request. Scripture quotations are from the ESV® Bible.
 */
const JOHN_3_WINDOW: Record<number, string> = {
  14: "And as Moses lifted up the serpent in the wilderness, so must the Son of Man be lifted up,",
  15: "that whoever believes in him may have eternal life.",
  16: "For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.",
  17: "For God did not send his Son into the world to condemn the world, but in order that the world might be saved through him.",
  18: "Whoever believes in him is not condemned, but whoever does not believe is condemned already, because he has not believed in the name of the only Son of God.",
  19: "And this is the judgment: the light has come into the world, and people loved the darkness rather than the light because their works were evil.",
  20: "For everyone who does wicked things hates the light and does not come to the light, lest his works should be exposed.",
};

const JOHN_3_PAD =
  "And there was a man of the Pharisees, named Nicodemus, a ruler of the Jews: the same came to Jesus by night, and said unto him, Rabbi, we know that thou art a teacher come from God: for no man can do these miracles that thou doest, except God be with him. ";

function john3Input(loaded: boolean): YearInReviewInput {
  const spec = buildYearInReviewPreviewSeed(3, 2026);
  const texts = new Map<string, string>();
  if (loaded) {
    for (let v = 1; v <= 36; v++) {
      texts.set(
        verseKey("John", 3, v),
        JOHN_3_WINDOW[v] ?? JOHN_3_PAD.repeat(2),
      );
    }
  }
  return {
    year: 2026,
    timeZone: spec.timeZone,
    now: Date.UTC(2026, 11, 10),
    notes: spec.notes.map((note, i) => {
      const createdAt = Date.parse(`${note.localDate}T12:00:00.000Z`);
      return {
        id: `n${i}`,
        createdAt,
        updatedAt: createdAt,
        text: note.content,
        refs: [
          {
            book: spec.book,
            chapter: spec.chapter,
            startVerse: note.verse,
            endVerse: note.verse,
          },
        ],
        localDate: note.localDate,
        timeZone: spec.timeZone,
      };
    }),
    highlights: spec.highlights.map((highlight, i) => {
      const createdAt = Date.parse(`${highlight.localDate}T12:00:00.000Z`);
      return {
        id: `h${i}`,
        book: spec.book,
        chapter: spec.chapter,
        verse: highlight.verse,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt,
        localDate: highlight.localDate,
        timeZone: spec.timeZone,
      };
    }),
    links: [],
    hearts: [],
    memory: { verses: [], passages: [] },
    texts,
  };
}

function pageInput(
  chapter: PageSheetChapter,
  state: PageSheetState,
): YearInReviewInput {
  if (chapter === "john3") return john3Input(state === "loaded");
  const input = buildSampleInput("full", 2026);
  return state === "loaded" ? input : { ...input, texts: new Map() };
}

function pageCardMarkup(
  chapter: PageSheetChapter,
  state: PageSheetState,
): string {
  const model = buildYearInReview(pageInput(chapter, state));
  const chapterLoad = (): ChapterLoad =>
    state === "failed" ? "failed" : "loading";
  const inner = renderToStaticMarkup(
    <StageContext.Provider
      value={{
        ...STILL_STAGE,
        chapterLoad: state === "loaded" ? STILL_STAGE.chapterLoad : chapterLoad,
      }}
    >
      <PageCard model={model} />
    </StageContext.Provider>,
  );
  const sample = chapter === "psalm23";
  return `
<div class="year-in-review${sample ? " sample" : ""}">
  <main>
    <div class="frame light${sample ? " has-switcher" : ""}">
      <div class="prog" aria-hidden><i class="on"></i></div>
      <button type="button" class="close" aria-label="Close Year in Review" title="Close"></button>
      <div class="host">
        <div class="card t-parch" data-card="page">${inner}</div>
      </div>
      ${
        sample
          ? `<nav class="seg" aria-label="Sample profile">
        <a>Everything</a><a>Small counts</a><a>Notes only</a><a>Memory only</a>
      </nav>`
          : ""
      }
    </div>
  </main>
</div>`;
}

async function readySheetPage(width: number, height: number, body: string) {
  const page = await layout.openPage({
    viewport: { width, height },
    stylesheets: [SHELL_CSS, CARDS_CSS],
    body,
  });
  await page.evaluate(() => {
    document.documentElement.lang = "en";
  });
  await page.addStyleTag({ url: YIR_FONTS });
  await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load("400 19px Newsreader"),
      document.fonts.load("500 28px Newsreader"),
      document.fonts.load("500 13px Inter"),
    ]);
    await document.fonts.ready;
  });
  return page;
}

async function measurePagePlaceholder(width: number, height: number) {
  const page = await readySheetPage(
    width,
    height,
    pageCardMarkup("psalm23", "loading"),
  );
  const report = await page.evaluate(() => {
    const ph = document.querySelector(".sheet .ph");
    const bars = [...document.querySelectorAll(".sheet .ph i")].map((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        width: box.width,
        height: box.height,
        animationName: style.animationName,
      };
    });
    return {
      count: bars.length,
      still: ph?.classList.contains("still") === true,
      bars,
    };
  });
  await page.close();
  return report;
}

async function measurePageSheet(
  chapter: PageSheetChapter,
  state: PageSheetState,
  width: number,
  height: number,
): Promise<PageSheetBox> {
  const page = await readySheetPage(
    width,
    height,
    pageCardMarkup(chapter, state),
  );
  const report = await page.evaluate(() => {
    const sheet = document.querySelector(".sheet");
    const vis = document.querySelector(".vis");
    const pageEl = document.querySelector(".page");
    if (
      !(sheet instanceof HTMLElement) ||
      !(vis instanceof HTMLElement) ||
      !(pageEl instanceof HTMLElement)
    ) {
      throw new Error("missing sheet");
    }
    const verseNodes = [...sheet.querySelectorAll<HTMLElement>("[data-v]")];
    const marked = verseNodes
      .filter((s) => s.querySelector("mark"))
      .map((s) => Number(s.dataset.v));
    const lo = Math.max(1, (marked[0] ?? 1) - 2);
    const hi = (marked[marked.length - 1] ?? 1) + 2;
    const fits = () => {
      if (!sheet.querySelector("[data-v]")) {
        const visEl = sheet.closest(".vis");
        if (
          !sheet.closest(".has-switcher") &&
          visEl instanceof HTMLElement &&
          visEl.clientHeight > 0
        ) {
          const lh = parseFloat(getComputedStyle(sheet).lineHeight) || 0;
          return sheet.scrollHeight <= visEl.clientHeight - lh + 1;
        }
      }
      return sheet.scrollHeight <= sheet.clientHeight + 1;
    };
    const windowed = (on: boolean) => {
      verseNodes.forEach((s) => {
        const v = Number(s.dataset.v);
        s.hidden = on && (v < lo || v > hi);
      });
      sheet.querySelectorAll<HTMLElement>("[data-ell]").forEach((s) => {
        s.hidden =
          !on || (s.dataset.ell === "lo" ? lo <= 1 : hi >= verseNodes.length);
      });
    };
    windowed(false);
    let sized = false;
    for (let f = 19; f >= 12; f--) {
      sheet.style.fontSize = `${f}px`;
      if (fits()) {
        sized = true;
        break;
      }
    }
    if (!sized) {
      if (!sheet.querySelector("[data-v]")) {
        sheet.style.fontSize = "19px";
      } else {
        windowed(true);
        for (let f = 19; f >= 11; f--) {
          sheet.style.fontSize = `${f}px`;
          if (fits()) break;
        }
      }
    }
    const box = sheet.getBoundingClientRect();
    const sub = sheet.querySelector(".load-fail-copy .sub");
    const btn = sheet.querySelector(".load-fail-copy .btn");
    const phSize = sheet.querySelector(".ph-size");
    const failGap =
      sub instanceof HTMLElement && btn instanceof HTMLElement
        ? btn.getBoundingClientRect().top - sub.getBoundingClientRect().bottom
        : null;
    const ink =
      sheet.querySelector(".ph-size") ?? sheet.querySelector("p:not(.sub)");
    const inkStyle = getComputedStyle(ink instanceof Element ? ink : sheet);
    return {
      x: Math.round(box.x * 10) / 10,
      y: Math.round(box.y * 10) / 10,
      width: Math.round(box.width * 10) / 10,
      height: Math.round(box.height * 10) / 10,
      visHeight: Math.round(vis.getBoundingClientRect().height * 10) / 10,
      alignItems: getComputedStyle(pageEl).alignItems,
      failGap,
      fontSize: inkStyle.fontSize,
      fontFamily: inkStyle.fontFamily,
      maxWidth700: matchMedia("(max-width: 700px)").matches,
      minWidth701: matchMedia("(min-width: 701px)").matches,
      phMarginBottom:
        phSize instanceof HTMLElement
          ? getComputedStyle(phSize).marginBottom
          : "none",
      overflow: sheet.scrollHeight - sheet.clientHeight,
    };
  });
  await page.close();
  return report;
}
