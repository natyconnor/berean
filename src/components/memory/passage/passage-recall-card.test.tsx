import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PassageRecallCard } from "./passage-recall-card";

vi.mock("framer-motion", async () => {
  const actual =
    await vi.importActual<typeof import("framer-motion")>("framer-motion");
  return {
    ...actual,
    useReducedMotion: () => true,
  };
});

describe("PassageRecallCard result banner", () => {
  const VERSE = "Preserve me, O God, for in you I take refuge.";

  function renderTypingCard(onSubmit = () => Promise.resolve(true)) {
    return render(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText={VERSE}
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "tokens",
          tokens: [{ text: "P", word: true, masked: false }],
        }}
        learnStage={1}
        stageReps={0}
        status="learning"
        onSubmit={onSubmit}
      />,
    );
  }

  it("shows the answer it graded, even when typing goes on during the save", async () => {
    const user = userEvent.setup();
    let save: (saved: boolean) => void = () => undefined;
    renderTypingCard(
      () =>
        new Promise((resolve) => {
          save = resolve;
        }),
    );

    const answer = screen.getByLabelText("Your verse");
    await user.click(answer);
    await user.paste(VERSE);
    await user.click(screen.getByRole("button", { name: /Check answer/ }));
    await user.type(answer, " and more words after it");
    save(true);

    await screen.findByRole("status");
    expect(screen.getByText("100% correct")).toBeVisible();
  });

  it("celebrates a word-for-word recall with emoji and praise, and no particles under reduced motion", async () => {
    const user = userEvent.setup();
    renderTypingCard();

    await user.click(screen.getByLabelText("Your verse"));
    await user.paste(VERSE);
    await user.click(screen.getByRole("button", { name: /Check answer/ }));

    const banner = await screen.findByRole("status");
    expect(banner).toHaveAttribute("data-tone", "exact");
    expect(screen.getByTestId("result-emoji")).toHaveTextContent("🎉");
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(screen.getByText("100% correct")).toBeVisible();
    expect(screen.queryByTestId("confetti-burst")).not.toBeInTheDocument();
  });

  it("keeps the pass mark in the same banner on a miss", async () => {
    const user = userEvent.setup();
    renderTypingCard();

    await user.click(screen.getByLabelText("Your verse"));
    await user.paste("Preserve me, O God, for in you I hide.");
    await user.click(screen.getByRole("button", { name: /Check answer/ }));

    const banner = await screen.findByRole("status");
    expect(banner).not.toHaveAttribute("data-tone", "exact");
    expect(banner).toHaveTextContent(/\d+% correct · you need 85% to pass/);
    expect(screen.getByTestId("result-emoji")).not.toHaveTextContent("🎉");
  });
});

describe("PassageRecallCard step label and focus", () => {
  it("shows the current First letters step, not completed count", () => {
    render(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText="Preserve me, O God, for in you I take refuge."
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "tokens",
          tokens: [{ text: "P", word: true, masked: false }],
        }}
        learnStage={1}
        stageReps={0}
        status="learning"
        showJourneyBar
        onSubmit={() => Promise.resolve(true)}
      />,
    );

    expect(
      screen.getByText(/First letters · 1 of \d+ today/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/First letters · 0 of/)).not.toBeInTheDocument();
  });

  it("focuses the answer box after Read Continue", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve(true));

    const { rerender } = render(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="Read"
        title="Psalm 16:1"
        promptLine="Read it through, then continue"
        versePlainText="Preserve me, O God, for in you I take refuge."
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "text",
          text: "Preserve me, O God, for in you I take refuge.",
          label: "Hint",
        }}
        learnStage={0}
        stageReps={0}
        status="learning"
        showJourneyBar
        readContinue
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Continue/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalled();
    });

    // Parent adopts the next band and flips readContinue off — mirror that.
    rerender(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText="Preserve me, O God, for in you I take refuge."
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "tokens",
          tokens: [{ text: "P", word: true, masked: false }],
        }}
        learnStage={1}
        stageReps={0}
        status="learning"
        showJourneyBar
        readContinue={false}
        onSubmit={onSubmit}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Your verse")).toHaveFocus();
    });
  });

  it("labels the check button Saving... while the grade is saving", async () => {
    const user = userEvent.setup();
    let resolveSubmit!: (value: boolean) => void;
    const pending = new Promise<boolean>((resolve) => {
      resolveSubmit = resolve;
    });

    render(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText="Preserve me, O God, for in you I take refuge."
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "tokens",
          tokens: [{ text: "P", word: true, masked: false }],
        }}
        learnStage={1}
        stageReps={0}
        status="learning"
        onSubmit={() => pending}
      />,
    );

    const answer = screen.getByLabelText("Your verse");
    await user.click(answer);
    await user.paste("not the verse");
    await user.click(screen.getByRole("button", { name: /Check answer/ }));

    const saving = await screen.findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(saving).toHaveAttribute("aria-busy", "true");
    expect(saving.querySelector("[data-icon=spinner]")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: /Check answer|Try again/ }),
    ).not.toBeInTheDocument();

    resolveSubmit(true);

    const tryAgain = await screen.findByRole("button", { name: /Try again/ });
    await waitFor(() => {
      expect(tryAgain).toBeEnabled();
      expect(tryAgain).not.toHaveAttribute("aria-busy");
    });
    expect(
      screen.queryByRole("button", { name: "Saving…" }),
    ).not.toBeInTheDocument();
  });
});

describe("PassageRecallCard practice time", () => {
  const VERSE = "Preserve me, O God, for in you I take refuge.";

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["frontier", "each try at a new verse on its own", [60_000, 60_000]],
    ["review", "a review's whole card", [60_000, 180_000]],
  ] as const)("times a %s card: %s", async (mode, _what, expected) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const user = userEvent.setup();
    const durations: number[] = [];
    render(
      <PassageRecallCard
        mode={mode}
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText={VERSE}
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{ type: "hidden", message: "No hint" }}
        learnStage={1}
        stageReps={0}
        status="learning"
        onSubmit={({ durationMs }) => {
          durations.push(durationMs);
          return Promise.resolve(true);
        }}
      />,
    );

    const tryVerse = async () => {
      await user.click(await screen.findByRole("textbox"));
      await user.paste(VERSE);
      vi.setSystemTime(Date.now() + 60_000);
      await user.click(screen.getByRole("button", { name: /Check answer/ }));
    };
    await tryVerse();
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    // A minute reading the result.
    vi.setSystemTime(Date.now() + 60_000);
    await user.click(continueButton);
    await tryVerse();

    await waitFor(() => expect(durations).toHaveLength(2));
    expect(durations.map((ms) => Math.round(ms / 1000) * 1000)).toEqual(
      expected,
    );
  });
});

describe("PassageRecallCard result fresh press", () => {
  const VERSE = "Preserve me, O God, for in you I take refuge.";

  function keyEnter(target: Element, repeat = false) {
    fireEvent.keyDown(target, { key: "Enter", repeat });
  }

  function keyEnterUp(target: Element) {
    fireEvent.keyUp(target, { key: "Enter" });
  }

  function renderTypingCard(
    args: {
      onSubmit?: () => Promise<boolean>;
      onContinueAfterResult?: () => void | Promise<boolean>;
    } = {},
  ) {
    return render(
      <PassageRecallCard
        mode="frontier"
        phaseLabel="First letters"
        title="Psalm 16:1"
        promptLine="Type what you remember"
        versePlainText={VERSE}
        loading={false}
        error={null}
        retry={() => undefined}
        hint={{
          type: "tokens",
          tokens: [{ text: "P", word: true, masked: false }],
        }}
        learnStage={1}
        stageReps={0}
        status="learning"
        onSubmit={args.onSubmit ?? (() => Promise.resolve(true))}
        onContinueAfterResult={args.onContinueAfterResult}
      />,
    );
  }

  async function typeVerse(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByLabelText("Your verse"));
    await user.paste(VERSE);
  }

  /** Continue is in the page a moment before it takes focus and Enter works. */
  async function findFocusedContinue() {
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    await waitFor(() => expect(continueButton).toHaveFocus());
    return continueButton;
  }

  it("keeps the result when Enter is held through Check, then advances after release", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    const answer = screen.getByLabelText("Your verse");
    keyEnter(answer);

    const continueButton = await findFocusedContinue();
    keyEnter(continueButton, true);
    expect(onContinueAfterResult).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeVisible();

    keyEnterUp(continueButton);
    keyEnter(continueButton);
    await waitFor(() => {
      expect(onContinueAfterResult).toHaveBeenCalledTimes(1);
    });
  });

  it("checks then advances on two separate Enter presses", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    const answer = screen.getByLabelText("Your verse");
    keyEnter(answer);
    keyEnterUp(answer);

    const continueButton = await findFocusedContinue();
    keyEnter(continueButton);
    keyEnterUp(continueButton);
    await waitFor(() => {
      expect(onContinueAfterResult).toHaveBeenCalledTimes(1);
    });
  });

  it("advances from the result on a fresh Space", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    const answer = screen.getByLabelText("Your verse");
    keyEnter(answer);
    keyEnterUp(answer);

    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    fireEvent.keyDown(continueButton, { key: " " });
    fireEvent.keyUp(continueButton, { key: " " });
    fireEvent.click(continueButton, { detail: 0 });
    await waitFor(() => {
      expect(onContinueAfterResult).toHaveBeenCalledTimes(1);
    });
  });

  it("advances from the result on a programmatic click", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    await user.click(screen.getByRole("button", { name: /Check answer/ }));
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    continueButton.click();
    await waitFor(() => {
      expect(onContinueAfterResult).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps the result when Space is held through Check", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    const check = screen.getByRole("button", { name: /Check answer/ });
    fireEvent.keyDown(check, { key: " " });
    await user.click(check);

    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    fireEvent.click(continueButton, { detail: 0 });
    expect(onContinueAfterResult).not.toHaveBeenCalled();

    fireEvent.keyUp(continueButton, { key: " " });
    fireEvent.click(continueButton, { detail: 0 });
    expect(onContinueAfterResult).not.toHaveBeenCalled();
  });

  it("ignores a double-click on Check answer, then a later click continues", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    renderTypingCard({ onContinueAfterResult });
    await typeVerse(user);
    await user.click(screen.getByRole("button", { name: /Check answer/ }));

    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    fireEvent.click(continueButton, { detail: 2 });
    expect(onContinueAfterResult).not.toHaveBeenCalled();

    await user.click(continueButton);
    await waitFor(() => {
      expect(onContinueAfterResult).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps a counted result when Enter is held through Check after the save", async () => {
    const user = userEvent.setup();
    const onContinueAfterResult = vi.fn();
    let resolveSubmit!: (value: boolean) => void;
    const pending = new Promise<boolean>((resolve) => {
      resolveSubmit = resolve;
    });
    renderTypingCard({
      onSubmit: () => pending,
      onContinueAfterResult,
    });
    await typeVerse(user);
    keyEnter(screen.getByLabelText("Your verse"));

    expect(
      await screen.findByRole("button", { name: "Saving…" }),
    ).toBeVisible();
    resolveSubmit(true);

    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    await waitFor(() => {
      expect(continueButton).toBeEnabled();
    });
    keyEnter(continueButton, true);
    expect(onContinueAfterResult).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();
  });
});
