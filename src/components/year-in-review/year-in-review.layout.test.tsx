/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import path from "node:path";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { findChromeExecutable } from "@/test/find-chrome";
import { STILL_STAGE } from "@/test/still-stage";
import { CARD_COMPONENTS } from "./card-registry";
import { StageContext } from "./stage-api";

/**
 * jsdom doesn't apply these layout rules, so this loads the real CSS in
 * headless Chrome and checks the fullscreen shell at desktop and phone sizes.
 */

const CHROME_SKIP_NOTE =
  "Chrome not found. Set CHROME_PATH to run the year in review layout test.";

const chromeExecutablePath = findChromeExecutable();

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

let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let origin = "";

beforeAll(async () => {
  if (!chromeExecutablePath) return;
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error("Vite did not bind a TCP port for the layout test");
  }
  origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({
    executablePath: chromeExecutablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function measure(width: number, height: number) {
  if (!browser) throw new Error("no browser");
  const css = (name: string) =>
    `<link rel="stylesheet" href="${origin}/src/components/year-in-review/${name}">`;
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(
    `<!doctype html><html><head>${css("year-in-review.css")}</head><body style="margin:0">${MARKUP}</body></html>`,
    { waitUntil: "load" },
  );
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
  cardId: "home" | "poem" | "word" | "line",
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
  if (cardId === "poem") return ".poembox";
  if (cardId === "word") return ".lane:last-child li:last-child";
  return ".opt:last-child";
}

async function measurePillClearance(cardId: "home" | "poem" | "word" | "line") {
  if (!browser) throw new Error("no browser");
  const css = (name: string) =>
    `<link rel="stylesheet" href="${origin}/src/components/year-in-review/${name}">`;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(
    `<!doctype html><html><head>${css("year-in-review.css")}${css("year-in-review-cards.css")}</head><body style="margin:0">${switcherSlideMarkup(cardId)}</body></html>`,
    { waitUntil: "load" },
  );
  const selector = lastContentSelector(cardId);
  const report = await page.evaluate(async (lastSel) => {
    const card = document.querySelector(".card");
    const pill = document.querySelector(".seg");
    const last = document.querySelector(lastSel);
    const poembox = document.querySelector(".poembox");
    if (
      !(card instanceof HTMLElement) ||
      !(pill instanceof HTMLElement) ||
      !(last instanceof HTMLElement)
    ) {
      throw new Error("missing slide, pill, or last content");
    }
    card.scrollTop = card.scrollHeight;
    if (poembox instanceof HTMLElement)
      poembox.scrollTop = poembox.scrollHeight;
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
  if (!browser) throw new Error("no browser");
  const css = (name: string) =>
    `<link rel="stylesheet" href="${origin}/src/components/year-in-review/${name}">`;
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(
    `<!doctype html><html><head>${css("year-in-review.css")}${css("year-in-review-cards.css")}</head><body style="margin:0">${switcherSlideMarkup("home")}</body></html>`,
    { waitUntil: "load" },
  );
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

describe.skipIf(!chromeExecutablePath)(
  "Year in Review fullscreen shell",
  () => {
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

    it.each(["home", "poem", "word", "line"] as const)(
      "scrolls %s content above the sample pill at 390×844",
      async (cardId) => {
        const report = await measurePillClearance(cardId);
        expect(report.lastBottom).toBeLessThanOrEqual(report.pillTop);
      },
    );
  },
);

if (!chromeExecutablePath) console.info(CHROME_SKIP_NOTE);
