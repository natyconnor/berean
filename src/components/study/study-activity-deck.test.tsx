import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexMock, LOADING } from "@/test/convex-mock";
import { api } from "../../../convex/_generated/api";
import { StudyActivityDeck } from "./study-activity-deck";
import type { StudyCard } from "./study-card-model";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@/hooks/use-esv-reference", () => ({
  useEsvReference: () => ({ data: null, loading: false, error: null }),
}));

const CARD: StudyCard = {
  type: "teach",
  id: "teach-1",
  reference: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
  passageNotes: [],
};

const pressEnter = (init?: KeyboardEventInit) =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "Enter",
    ...init,
  });
const doneButton = () => screen.queryByRole("button", { name: /done/i });

describe("StudyActivityDeck Enter key", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    convexMock
      .query(api.userSettings.getTutorialStatus)
      .mockReturnValue(LOADING);
    render(<StudyActivityDeck cards={[CARD]} scopeLabel="John 3" />);
    // Let the opening deal finish.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  });

  afterEach(() => vi.useRealTimers());

  it("reveals the card, then finishes it, from the outline box", () => {
    screen.getByLabelText("Your teach outline").focus();
    pressEnter();
    expect(doneButton()).toBeInTheDocument();
    pressEnter();
    expect(doneButton()).not.toBeInTheDocument();
  });

  it("adds a line in the follow-up note box and keeps the card", () => {
    pressEnter();
    const note = screen.getByLabelText("New note for this passage");
    note.focus();
    fireEvent.change(note, { target: { value: "Whoever believes" } });

    // True when nothing cancelled the key, so the browser adds the line.
    expect(pressEnter()).toBe(true);
    expect(note).toBeInTheDocument();
    expect(note).toHaveValue("Whoever believes");
    expect(doneButton()).toBeInTheDocument();
  });

  it("ignores an Enter that picks a suggestion from an input method", () => {
    screen.getByLabelText("Your teach outline").focus();
    pressEnter({ isComposing: true });
    expect(doneButton()).not.toBeInTheDocument();
  });
});
