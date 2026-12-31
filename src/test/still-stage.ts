import type { StageApi } from "@/components/year-in-review/stage-api";

/** A Year in review stage with motion off and no hover tip or navigation. */
export const STILL_STAGE: StageApi = {
  tip: () => undefined,
  hideTip: () => undefined,
  reducedMotion: true,
  restart: () => undefined,
  next: () => undefined,
  sample: true,
  chapterLoad: () => "ready",
  retryChapter: () => undefined,
};
