import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import {
  StageContext,
  type CardProps,
  type StageApi,
} from "@/components/year-in-review/stage-api";
import { STILL_STAGE } from "./still-stage";

/** Renders one Year in review card on a still stage (no motion). */
export function renderYearInReviewCard(
  Card: ComponentType<CardProps>,
  model: YearInReviewModel,
  stage: Partial<StageApi> = {},
) {
  return render(
    <StageContext.Provider value={{ ...STILL_STAGE, ...stage }}>
      <Card model={model} />
    </StageContext.Provider>,
  );
}
