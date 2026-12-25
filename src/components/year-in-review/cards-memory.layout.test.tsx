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
import { HeartCard } from "./cards-memory";
import { StageContext, type StageApi } from "./stage-api";

/**
 * jsdom doesn't lay out flex wrapping, so this renders the heart wall in
 * headless Chrome with the deck's real CSS and measures every brick.
 */

const CHROME_SKIP_NOTE =
  "Chrome not found. Set CHROME_PATH to run the year in review layout test.";

const chromeExecutablePath = findChromeExecutable();

/** The deck's frame at a 1280×800 window, as the tester saw it. */
const FRAME_WIDTH = 1000;

function heartMarkup(): string {
  // Small counts: 12 or fewer bricks, one of them a long passage (Psalm 23).
  const model = buildYearInReview(buildSampleInput("reduced", 2026));
  const card = model.cards.find((c) => c.id === "heart");
  if (!card) throw new Error("no heart card");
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
      <div className="frame" style={{ width: FRAME_WIDTH }}>
        <div className="host">
          <div className={`card t-${card.theme}`} data-card="heart">
            <StageContext.Provider value={api}>
              <HeartCard model={model} />
            </StageContext.Provider>
          </div>
        </div>
      </div>
    </div>,
  );
}

let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let report: { wall: number; bricks: { label: string; overflow: number }[] } = {
  wall: 0,
  bricks: [],
};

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
  const origin = `http://127.0.0.1:${address.port}`;
  const css = (name: string) =>
    `<link rel="stylesheet" href="${origin}/src/components/year-in-review/${name}">`;
  browser = await chromium.launch({
    executablePath: chromeExecutablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  await page.setContent(
    `<!doctype html><html><head>${css("year-in-review.css")}${css("year-in-review-cards.css")}</head><body style="margin:0">${heartMarkup()}</body></html>`,
    { waitUntil: "load" },
  );
  await page.waitForFunction(() => {
    const wall = document.querySelector(".wall");
    return !!wall && getComputedStyle(wall).display === "flex";
  });
  report = await page.evaluate(() => {
    const wall = document.querySelector(".wall");
    if (!wall) throw new Error("no wall");
    const box = wall.getBoundingClientRect();
    return {
      wall: Math.round(box.width),
      bricks: [...wall.querySelectorAll("i")].map((brick) => {
        const r = brick.getBoundingClientRect();
        return {
          label: brick.querySelector("b")?.textContent ?? "",
          overflow: Math.round(
            Math.max(r.right - box.right, box.left - r.left),
          ),
        };
      }),
    };
  });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

describe.skipIf(!chromeExecutablePath)("heart wall layout", () => {
  it("keeps every brick, a long passage too, inside the wall", () => {
    expect(report.wall).toBeGreaterThan(0);
    expect(report.bricks.map((b) => b.label)).toContain("Psalm 23");
    const outside = report.bricks.filter((b) => b.overflow > 0);
    expect(outside).toEqual([]);
  });
});

if (!chromeExecutablePath) console.info(CHROME_SKIP_NOTE);
