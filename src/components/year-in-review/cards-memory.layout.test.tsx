/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { setUpLayoutBrowser } from "@/test/layout-browser";
import { STILL_STAGE } from "@/test/still-stage";
import { HeartCard } from "./cards-memory";
import { StageContext } from "./stage-api";

/**
 * jsdom doesn't lay out flex wrapping, so this renders the heart wall in
 * headless Chrome with the deck's real CSS and measures every brick.
 */

const layout = setUpLayoutBrowser();

/** The deck's frame at a 1280×800 window, as the tester saw it. */
const FRAME_WIDTH = 1000;

function heartMarkup(): string {
  // Small counts: 12 or fewer bricks, one of them a long passage (Psalm 23).
  const model = buildYearInReview(buildSampleInput("reduced", 2026));
  const card = model.cards.find((c) => c.id === "heart");
  if (!card) throw new Error("no heart card");
  return renderToStaticMarkup(
    <div className="year-in-review">
      <div className="frame" style={{ width: FRAME_WIDTH }}>
        <div className="host">
          <div className={`card t-${card.theme}`} data-card="heart">
            <StageContext.Provider value={STILL_STAGE}>
              <HeartCard model={model} />
            </StageContext.Provider>
          </div>
        </div>
      </div>
    </div>,
  );
}

let report: { wall: number; bricks: { label: string; overflow: number }[] } = {
  wall: 0,
  bricks: [],
};

beforeAll(async () => {
  if (!layout.chromeFound) return;
  const page = await layout.openPage({
    viewport: { width: 1280, height: 800 },
    stylesheets: [
      "src/components/year-in-review/year-in-review.css",
      "src/components/year-in-review/year-in-review-cards.css",
    ],
    body: heartMarkup(),
  });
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

describe.skipIf(!layout.chromeFound)("heart wall layout", () => {
  it("keeps every brick, a long passage too, inside the wall", () => {
    expect(report.wall).toBeGreaterThan(0);
    expect(report.bricks.map((b) => b.label)).toContain("Psalm 23");
    const outside = report.bricks.filter((b) => b.overflow > 0);
    expect(outside).toEqual([]);
  });
});
