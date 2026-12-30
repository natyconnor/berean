/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StrengthCard } from "@/components/year-in-review/cards-memory";
import { StageContext } from "@/components/year-in-review/stage-api";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildLearnGrid,
  learnSquareMetrics,
} from "@/lib/year-in-review/learn-grid";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { setUpLayoutBrowser } from "@/test/layout-browser";
import { STILL_STAGE } from "@/test/still-stage";

/**
 * jsdom does not lay out CSS grid, so this paints the time-to-learn calendar
 * in headless Chrome and checks it never overflows its vis column.
 */

const layout = setUpLayoutBrowser();

function markup(memorizedDays: number, masteredDays: number) {
  const model = {
    ...buildYearInReview(buildSampleInput("full", 2026)),
    timeToLearn: { memorizedDays, masteredDays },
  };
  const card = model.cards.find((c) => c.id === "strength");
  if (!card) throw new Error("no strength card");
  return renderToStaticMarkup(
    <div className="year-in-review">
      <div className="frame">
        <div className="host">
          <div className={`card t-${card.theme}`} data-card="strength">
            <StageContext.Provider value={STILL_STAGE}>
              <StrengthCard model={model} />
            </StageContext.Provider>
          </div>
        </div>
      </div>
    </div>,
  );
}

/** Lays out the card on a 390px phone. */
async function layoutCard(memorizedDays: number, masteredDays: number) {
  const grid = buildLearnGrid(memorizedDays, masteredDays);
  const page = await layout.openPage({
    viewport: { width: 390, height: 900 },
    stylesheets: [
      "src/components/year-in-review/year-in-review.css",
      "src/components/year-in-review/year-in-review-cards.css",
    ],
    body: markup(memorizedDays, masteredDays),
    bodyStyle: "margin:0;background:#111",
  });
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
      overflow: s.right - c.right,
    };
  }, grid.cols * grid.rows);
  await page.close();
  return report;
}

describe.skipIf(!layout.chromeFound)("time-to-learn calendar layout", () => {
  it.each([
    { cols: 14, memorizedDays: 2, masteredDays: 86 },
    { cols: 28, memorizedDays: 40, masteredDays: 300 },
  ])(
    "keeps the $cols-col $masteredDays-day grid inside the vis at 390px",
    async ({ memorizedDays, masteredDays }) => {
      const report = await layoutCard(memorizedDays, masteredDays);
      expect(report.scrollOk).toBe(true);
      expect(report.overflow).toBeLessThanOrEqual(0);
    },
  );
});
