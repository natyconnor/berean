/**
 * @vitest-environment node
 */
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StrengthCard } from "@/components/year-in-review/cards-memory";
import {
  StageContext,
  type StageApi,
} from "@/components/year-in-review/stage-api";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildLearnGrid,
  learnSquareMetrics,
} from "@/lib/year-in-review/learn-grid";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { findChromeExecutable } from "@/test/find-chrome";

/**
 * jsdom does not lay out CSS grid, so this paints the time-to-learn calendar
 * in headless Chrome and checks it never overflows its vis column.
 */

const CHROME_SKIP_NOTE =
  "Chrome not found. Set CHROME_PATH to run the year in review layout test.";

const chromeExecutablePath = findChromeExecutable();
const ARTIFACTS = "/opt/cursor/artifacts";

function markup(timeToLearn: {
  memorizedDays: number;
  masteredDays: number | null;
  memorizedCount: number;
  masteredCount: number;
}) {
  const model = {
    ...buildYearInReview(buildSampleInput("full", 2026)),
    timeToLearn,
  };
  const card = model.cards.find((c) => c.id === "strength");
  if (!card) throw new Error("no strength card");
  const api: StageApi = {
    tip: () => undefined,
    hideTip: () => undefined,
    toast: () => undefined,
    reducedMotion: true,
    anim: false,
    card,
    restart: () => undefined,
    next: () => undefined,
    sample: true,
  };
  return renderToStaticMarkup(
    <div className="year-in-review">
      <div className="frame">
        <div className="host">
          <div className={`card t-${card.theme}`} data-card="strength">
            <StageContext.Provider value={api}>
              <StrengthCard model={model} />
            </StageContext.Provider>
          </div>
        </div>
      </div>
    </div>,
  );
}

let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let origin = "";

beforeAll(async () => {
  if (!chromeExecutablePath) return;
  if (existsSync("/opt/cursor")) mkdirSync(ARTIFACTS, { recursive: true });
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

async function layoutCard(
  timeToLearn: {
    memorizedDays: number;
    masteredDays: number | null;
    memorizedCount: number;
    masteredCount: number;
  },
  width: number,
  shotFile?: string,
) {
  if (!browser) throw new Error("no browser");
  const grid = buildLearnGrid(
    timeToLearn.memorizedDays,
    timeToLearn.masteredDays,
  );
  const css = (name: string) =>
    `<link rel="stylesheet" href="${origin}/src/components/year-in-review/${name}">`;
  const page = await browser.newPage({
    viewport: { width, height: 900 },
  });
  await page.setContent(
    `<!doctype html><html><head>${css("year-in-review.css")}${css("year-in-review-cards.css")}</head><body style="margin:0;background:#111">${markup(timeToLearn)}</body></html>`,
    { waitUntil: "load" },
  );
  await page.waitForFunction(() => document.querySelector(".learn-cal"));
  const box = await page.evaluate(() => {
    const cal = document.querySelector(".learn-cal");
    if (!(cal instanceof HTMLElement)) throw new Error("no learn-cal");
    return { w: cal.clientWidth, h: cal.clientHeight };
  });
  const metrics = learnSquareMetrics(grid.cols, grid.rows, box.w, box.h);
  await page.evaluate((m) => {
    const cal = document.querySelector(".learn-cal");
    if (!(cal instanceof HTMLElement)) throw new Error("no learn-cal");
    cal.style.setProperty("--s", `${m.size}px`);
    cal.style.setProperty("--gap", `${m.gap}px`);
    cal.style.setProperty("--gutter", `${m.gutter}px`);
    cal.style.setProperty("--gutter-gap", `${m.gutterGap}px`);
    cal.style.setProperty("--rg", `${m.ringGap}px`);
    cal.style.setProperty("--rt", `${m.ringGap + m.ring}px`);
    cal.style.setProperty("--ring-spread", `${m.ringSpread}px`);
  }, metrics);
  const report = await page.evaluate((lastDay) => {
    const cal = document.querySelector(".learn-cal");
    const last = document.querySelector(`[data-learn-day="${lastDay}"]`);
    if (!(cal instanceof HTMLElement) || !(last instanceof HTMLElement)) {
      throw new Error("missing calendar or last square");
    }
    const c = cal.getBoundingClientRect();
    const s = last.getBoundingClientRect();
    return {
      scrollOk: cal.scrollWidth <= cal.clientWidth,
      squareRight: s.right,
      calRight: c.right,
      overflow: s.right - c.right,
    };
  }, grid.cols * grid.rows);
  if (shotFile && existsSync("/opt/cursor")) {
    await page
      .locator(".card")
      .screenshot({ path: `${ARTIFACTS}/${shotFile}` });
  }
  await page.close();
  return report;
}

describe.skipIf(!chromeExecutablePath)("time-to-learn calendar layout", () => {
  it("keeps the 14-col 86-day grid inside the vis at 390px", async () => {
    const report = await layoutCard(
      {
        memorizedDays: 2,
        masteredDays: 86,
        memorizedCount: 4,
        masteredCount: 2,
      },
      390,
      "time-to-learn-narrow.png",
    );
    expect(report.scrollOk).toBe(true);
    expect(report.overflow).toBeLessThanOrEqual(0);
  });

  it("keeps the 28-col 300-day grid inside the vis at 390px", async () => {
    const report = await layoutCard(
      {
        memorizedDays: 40,
        masteredDays: 300,
        memorizedCount: 4,
        masteredCount: 2,
      },
      390,
    );
    expect(report.scrollOk).toBe(true);
    expect(report.overflow).toBeLessThanOrEqual(0);
  });
});

if (!chromeExecutablePath) console.info(CHROME_SKIP_NOTE);
