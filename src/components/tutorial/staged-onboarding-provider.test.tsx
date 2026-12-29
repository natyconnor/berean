import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FEATURE_HINTS,
  HINT_QUEUE_COOLDOWN_MS,
  type FeatureHintId,
} from "@/lib/feature-hints";
import type { OnboardingMilestones } from "@/lib/staged-onboarding-thresholds";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../../convex/_generated/api";
import { StagedOnboardingProvider } from "./staged-onboarding-provider";
import { useFeatureHint, type FeatureHintState } from "./use-feature-hint";

vi.mock("convex/react", () => import("@/test/convex-mock"));

vi.mock("@/lib/dev-log", () => ({
  logInteraction: vi.fn(),
}));

const milestones: OnboardingMilestones = {
  notesCount: 0,
  taggedNotesCount: 0,
  distinctTagCount: 0,
  heartsCount: 0,
  hasInlineVerseLink: false,
  hasExplicitVerseLink: false,
  starterTagCount: 0,
  customTagCount: 0,
};

function TestProvider({ children }: { children: ReactNode }) {
  return (
    <StagedOnboardingProvider milestones={milestones} hints={[]}>
      {children}
    </StagedOnboardingProvider>
  );
}

function HintProbe({
  hintId,
  label,
  trigger = true,
  useDisplayQueue = true,
}: {
  hintId: FeatureHintId;
  label: string;
  trigger?: boolean;
  useDisplayQueue?: boolean;
}) {
  const state: FeatureHintState = useFeatureHint(hintId, trigger, {
    useDisplayQueue,
  });

  return (
    <section aria-label={label}>
      <div data-testid={`${label}-pending`}>{String(state.pending)}</div>
      <button type="button" onClick={state.complete}>
        Complete {label}
      </button>
      <button type="button" onClick={state.dismiss}>
        Dismiss {label}
      </button>
    </section>
  );
}

describe("StagedOnboardingProvider hint queue", () => {
  beforeEach(() => {
    convexMock.mutation(api.onboarding.markHintShown).mockResolvedValue(null);
    convexMock.mutation(api.onboarding.completeHint).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a hint that is eligible at once under StrictMode", async () => {
    render(
      <StrictMode>
        <TestProvider>
          <HintProbe
            hintId={FEATURE_HINTS.VERSE_LINKS_AFTER_NOTES}
            label="verse-links"
          />
        </TestProvider>
      </StrictMode>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("verse-links-pending")).toHaveTextContent(
        "true",
      );
    });
  });

  it("keeps a hint open in one editor when another showing it closes", async () => {
    const editors = (labels: string[]) => (
      <TestProvider>
        {labels.map((label) => (
          <HintProbe
            key={label}
            hintId={FEATURE_HINTS.VERSE_LINKS_AFTER_NOTES}
            label={label}
          />
        ))}
      </TestProvider>
    );
    const { rerender } = render(editors(["first", "second"]));
    await waitFor(() => {
      expect(screen.getByTestId("second-pending")).toHaveTextContent("true");
    });

    rerender(editors(["second"]));
    expect(screen.getByTestId("second-pending")).toHaveTextContent("true");
  });

  it("shows the highest-priority eligible hint instead of the first mounted hint", async () => {
    render(
      <TestProvider>
        <HintProbe
          hintId={FEATURE_HINTS.VERSE_LINKS_AFTER_NOTES}
          label="verse-links"
        />
        <HintProbe
          hintId={FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY}
          label="search"
        />
      </TestProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("search-pending")).toHaveTextContent("true");
    });
    expect(screen.getByTestId("verse-links-pending")).toHaveTextContent(
      "false",
    );
  });

  it("waits for the cooldown before showing the next eligible hint", async () => {
    render(
      <TestProvider>
        <HintProbe
          hintId={FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY}
          label="search"
        />
        <HintProbe hintId={FEATURE_HINTS.EXPAND_NOTES_REVEAL} label="reading" />
      </TestProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("search-pending")).toHaveTextContent("true");
    });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Complete search" }));

    expect(screen.getByTestId("search-pending")).toHaveTextContent("false");
    expect(screen.getByTestId("reading-pending")).toHaveTextContent("false");

    act(() => {
      vi.advanceTimersByTime(HINT_QUEUE_COOLDOWN_MS - 1);
    });
    expect(screen.getByTestId("reading-pending")).toHaveTextContent("false");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    act(() => {
      vi.runOnlyPendingTimers();
    });
    expect(screen.getByTestId("reading-pending")).toHaveTextContent("true");
  });

  it("lets destination explainers bypass the global hint queue", () => {
    render(
      <TestProvider>
        <HintProbe
          hintId={FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY}
          label="search"
        />
        <HintProbe
          hintId={FEATURE_HINTS.MEMORIZE_EXPLAINER}
          label="memorize-explainer"
          useDisplayQueue={false}
        />
        <HintProbe
          hintId={FEATURE_HINTS.MEMORY_FIRST_OPEN_EXPLAINER}
          label="memory-explainer"
          useDisplayQueue={false}
        />
      </TestProvider>,
    );

    expect(screen.getByTestId("memorize-explainer-pending")).toHaveTextContent(
      "true",
    );
    expect(screen.getByTestId("memory-explainer-pending")).toHaveTextContent(
      "true",
    );
  });

  it("keeps a display-queue hint pending after markShown", async () => {
    function ShownProbe() {
      const state = useFeatureHint(
        FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY,
        true,
      );

      return (
        <section aria-label="search-reveal">
          <div data-testid="search-reveal-pending">{String(state.pending)}</div>
          <button type="button" onClick={state.markShown}>
            Mark shown
          </button>
          <button type="button" onClick={state.complete}>
            Complete
          </button>
        </section>
      );
    }

    render(
      <TestProvider>
        <ShownProbe />
      </TestProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("search-reveal-pending")).toHaveTextContent(
        "true",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Mark shown" }));

    expect(screen.getByTestId("search-reveal-pending")).toHaveTextContent(
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Complete" }));
    expect(screen.getByTestId("search-reveal-pending")).toHaveTextContent(
      "false",
    );
  });
});
