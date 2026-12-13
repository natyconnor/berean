import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview, type YirModel } from "@/lib/year-in-review/model";
import type { YirInput } from "@/lib/year-in-review/types";
import { CarriedCard, LadderCard } from "./cards-practice";
import { StageContext, type CardProps } from "./stage-api";

function renderCard(Card: ComponentType<CardProps>, model: YirModel) {
  const card = model.cards[0];
  if (!card) throw new Error("empty deck");
  render(
    <StageContext.Provider
      value={{
        tip: () => undefined,
        hideTip: () => undefined,
        toast: () => undefined,
        reducedMotion: true,
        anim: false,
        card,
        restart: () => undefined,
        next: () => undefined,
        sample: true,
      }}
    >
      <Card model={model} />
    </StageContext.Provider>,
  );
}

/** The sample year, with tries that recorded no time. */
function untimed(): YirInput {
  const input = buildSampleInput("full", 2026);
  const strip = <T extends { durationMs?: number }>(tries: T[]) =>
    tries.map((t) => ({ ...t, durationMs: undefined }));
  return {
    ...input,
    memory: {
      ...input.memory,
      verses: input.memory.verses.map((v) => ({ ...v, tries: strip(v.tries) })),
      passages: input.memory.passages.map((p) => ({
        ...p,
        tries: strip(p.tries),
      })),
    },
  };
}

describe("CarriedCard", () => {
  it("shows the time spent when there is some", () => {
    renderCard(CarriedCard, buildYearInReview(buildSampleInput("full", 2026)));
    expect(screen.getByText("Time reciting")).toBeInTheDocument();
    expect(screen.getByText("A typical practice day")).toBeInTheDocument();
  });

  it("leaves out the time lines when there's no time to report", () => {
    renderCard(CarriedCard, buildYearInReview(untimed()));
    expect(screen.getByRole("heading")).toHaveTextContent(/You recited/);
    expect(screen.queryByText("Time reciting")).not.toBeInTheDocument();
    expect(
      screen.queryByText("A typical practice day"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/0 minutes/)).not.toBeInTheDocument();
  });
});

describe("LadderCard", () => {
  const withAverage = (days: number): YirModel => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    return { ...model, ladder: { ...model.ladder, avgDaysToMemorized: days } };
  };

  it("says “the same day” instead of about 0 days", () => {
    renderCard(LadderCard, withAverage(0.3));
    expect(
      screen.getByText(/went from first read to Memorized the same day\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/about 0 days/)).not.toBeInTheDocument();
  });

  it("gives the days when it took longer", () => {
    renderCard(LadderCard, withAverage(6.4));
    expect(
      screen.getByText(/took about 6 days from first read to Memorized/),
    ).toBeInTheDocument();
  });
});
