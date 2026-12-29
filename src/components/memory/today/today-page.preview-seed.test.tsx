import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { todayModel } from "@/test/fixtures";

import { TodayPage } from "./today-page";

const NOW = Date.UTC(2026, 9, 12, 18);

const mocks = vi.hoisted(() => {
  const state: {
    today: unknown;
    cardProps: Array<{ hasMemory: boolean | undefined }>;
  } = { today: undefined, cardProps: [] };
  return state;
});

vi.mock("@/hooks/use-today-model", () => ({
  useTodayModel: () => mocks.today,
}));
vi.mock("@/components/memory/preview-memory-seed-card", () => ({
  PreviewMemorySeedCard: (props: { hasMemory: boolean | undefined }) => {
    mocks.cardProps.push(props);
    return null;
  },
}));
vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./doorway-cards", () => ({ DoorwayCards: () => null }));
vi.mock("./first-run", () => ({ FirstRun: () => null }));
vi.mock("./goal-grid", () => ({ GoalGrid: () => null }));
vi.mock("./memory-welcome-callout", () => ({
  MemoryWelcomeCallout: () => null,
}));
vi.mock("./start-something-new", () => ({ StartSomethingNew: () => null }));
vi.mock("./today-card", () => ({ TodayCard: () => null }));
vi.mock("@/hooks/use-live-now", () => ({ useLiveNow: () => NOW }));
vi.mock("@/lib/viewer-timezone", () => ({ getViewerTimeZone: () => "UTC" }));
vi.mock("@/lib/preview-test-tools", () => ({
  isPreviewTestToolsEnabled: () => true,
}));

function lastHasMemory() {
  return mocks.cardProps.at(-1)?.hasMemory;
}

describe("TodayPage sample-data emptiness (D18)", () => {
  beforeEach(() => {
    mocks.cardProps = [];
  });

  it("counts a passage-only account as not empty, so it isn't reseeded", () => {
    // A memorized passage that isn't due: caught up, with no in-Memory verses,
    // which a gate on the verse total would see as empty.
    mocks.today = todayModel({ state: "caughtUp" });
    render(<TodayPage />);
    expect(lastHasMemory()).toBe(true);
  });

  it("counts a truly empty account as empty, so it still auto-seeds", () => {
    mocks.today = todayModel();
    render(<TodayPage />);
    expect(lastHasMemory()).toBe(false);
  });

  it("is unknown while Today loads, so the seed waits", () => {
    mocks.today = undefined;
    render(<TodayPage />);
    expect(lastHasMemory()).toBeUndefined();
  });
});
