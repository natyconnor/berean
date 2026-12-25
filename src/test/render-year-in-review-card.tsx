import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import {
  StageContext,
  type CardProps,
  type StageApi,
} from "@/components/year-in-review/stage-api";

/** Renders one Year in review card on a still stage (no motion). */
export function renderYearInReviewCard(
  Card: ComponentType<CardProps>,
  model: YearInReviewModel,
  stage: Partial<StageApi> = {},
) {
  const card = model.cards[0];
  if (!card) throw new Error("empty deck");
  return render(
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
        ...stage,
      }}
    >
      <Card model={model} />
    </StageContext.Provider>,
  );
}
