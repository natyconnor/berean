import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readSearchWorkspaceState } from "@/lib/search-workspace-state";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../../convex/_generated/api";
import { useTutorial } from "./tutorial-context";
import { TutorialProvider } from "./tutorial-provider";

const mocks = vi.hoisted(() => {
  const location = { pathname: "/passage/John-1" };

  return {
    location,
    navigate: vi.fn((args: { to: string; params?: { passageId: string } }) => {
      if (args.to === "/settings") {
        location.pathname = "/settings";
        return Promise.resolve();
      }

      if (args.to === "/passage/$passageId" && args.params) {
        location.pathname = `/passage/${args.params.passageId}`;
      }

      return Promise.resolve();
    }),
  };
});

const completeMainTutorial = convexMock.mutation(
  api.userSettings.completeMainTutorial,
);
const completeAdvancedSearchTutorial = convexMock.mutation(
  api.userSettings.completeAdvancedSearchTutorial,
);

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: mocks.location.pathname }),
  useNavigate: () => mocks.navigate,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));

function TutorialTargets({ withMemorize = true }: { withMemorize?: boolean }) {
  return (
    <>
      <div data-tour-id="passage-verse-1">verse</div>
      <div data-tour-id="passage-add-note">add note</div>
      {withMemorize ? (
        <button type="button" data-tour-id="chapter-memorize">
          Memorize John 1
        </button>
      ) : null}
      <div data-tour-id="note-editor-body">note body</div>
    </>
  );
}

function MemorizeStepProbe() {
  const { finishedMainTourBeforeMemorizeStep } = useTutorial();
  return (
    <output aria-label="Finished before Memorize step">
      {String(finishedMainTourBeforeMemorizeStep)}
    </output>
  );
}

type TutorialProviderStatus = Parameters<
  typeof TutorialProvider
>[0]["tutorialStatus"];

function SearchTutorialTargets() {
  return (
    <>
      <input data-tour-id="search-query-input" aria-label="Search query" />
      <div data-tour-id="search-tag-filter">tag filter</div>
      <div data-tour-id="search-match-mode">match mode</div>
      <div data-tour-id="search-demo-result">result</div>
      <div data-tour-id="search-demo-scripture-context">context</div>
      <div data-tour-id="search-demo-go-to-verse">go to verse</div>
    </>
  );
}

function renderProvider(
  children: ReactNode = <TutorialTargets />,
  tutorialStatus: Partial<TutorialProviderStatus> = {},
) {
  return render(
    <TutorialProvider
      tutorialStatus={{
        categoryColors: {},
        ...tutorialStatus,
      }}
    >
      {children}
    </TutorialProvider>,
  );
}

describe("TutorialProvider", () => {
  beforeEach(() => {
    mocks.location.pathname = "/passage/John-1";
    mocks.navigate.mockClear();
    completeMainTutorial.mockResolvedValue({ completedAt: 1 });
    completeAdvancedSearchTutorial.mockResolvedValue({ completedAt: 1 });
    window.sessionStorage.clear();
    window.localStorage.clear();

    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 120,
        bottom: 24,
        width: 120,
        height: 24,
        toJSON: () => ({}),
      }),
    );

    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });

    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("walks through the first-run tour and never opens settings", async () => {
    const user = userEvent.setup();

    renderProvider();

    expect(await screen.findByText("Welcome to Berean")).toBeInTheDocument();
    expect(screen.getByText("1 / 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Add your first note")).toBeInTheDocument();
    expect(screen.getByText("2 / 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Memorize any passage")).toBeInTheDocument();
    expect(screen.getByText("3 / 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Write what stood out")).toBeInTheDocument();
    expect(screen.getByText("4 / 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => {
      expect(completeMainTutorial).toHaveBeenCalledWith({});
    });
    expect(
      mocks.navigate.mock.calls.some(
        ([args]) => (args as { to?: string }).to === "/settings",
      ),
    ).toBe(false);
  });

  it("does not redirect to settings when the main tutorial is skipped", async () => {
    const user = userEvent.setup();

    renderProvider();

    expect(await screen.findByText("Welcome to Berean")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Skip" }));

    await waitFor(() => {
      expect(completeMainTutorial).toHaveBeenCalledWith({});
    });
    expect(
      mocks.navigate.mock.calls.some(
        ([args]) => (args as { to?: string }).to === "/settings",
      ),
    ).toBe(false);
  });

  it.each([
    ["before", Date.UTC(2026, 9, 19), "true"],
    ["after", Date.UTC(2026, 9, 21), "false"],
  ])(
    "knows when the tour was finished %s it taught Memorize",
    (_when, mainTutorialCompletedAt, expected) => {
      renderProvider(<MemorizeStepProbe />, { mainTutorialCompletedAt });

      expect(
        screen.getByLabelText("Finished before Memorize step"),
      ).toHaveTextContent(expected);
    },
  );

  it("treats a new user who skips the tour as having had the Memorize step", async () => {
    const user = userEvent.setup();
    renderProvider(
      <>
        <TutorialTargets />
        <MemorizeStepProbe />
      </>,
    );

    await user.click(await screen.findByRole("button", { name: "Skip" }));

    expect(screen.queryByText("Welcome to Berean")).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("Finished before Memorize step"),
    ).toHaveTextContent("false");
  });

  it("spotlights the chapter Memorize button with the chapter's name", async () => {
    const user = userEvent.setup();

    renderProvider();

    await screen.findByText("Welcome to Berean");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Add your first note");
    await user.click(screen.getByRole("button", { name: "Next" }));

    const card = (await screen.findByText("Memorize any passage")).closest(
      "section",
    );
    expect(card).toHaveTextContent(
      "Use Memorize John 1 here, or heart a few verses and tap Memorize. A few minutes a day for about three days, and it's yours. A ring around a verse's heart shows how it's going.",
    );
    expect(card).toHaveStyle({ top: "40px" });
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("Add your first note")).toBeInTheDocument();
  });

  it("centers the Memorize step when the header button is hidden", async () => {
    const user = userEvent.setup();

    renderProvider(<TutorialTargets withMemorize={false} />);

    await screen.findByText("Welcome to Berean");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Add your first note");
    await user.click(screen.getByRole("button", { name: "Next" }));

    const card = (await screen.findByText("Memorize any passage")).closest(
      "section",
    );
    expect(card).toHaveStyle({ top: "50%", left: "50%" });
    expect(screen.queryByText("Preparing this step…")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Write what stood out")).toBeInTheDocument();
  });

  it("waits for passage targets before showing the first-run tour", async () => {
    renderProvider(<div>No passage content yet</div>);

    await waitFor(() => {
      expect(screen.queryByText("Welcome to Berean")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Preparing this step…")).not.toBeInTheDocument();
  });

  it("clears persisted search params after the search tutorial finishes", async () => {
    const user = userEvent.setup();
    mocks.location.pathname = "/search";
    window.localStorage.setItem(
      "search_workspace_state_v1",
      JSON.stringify({
        params: { q: "jesus", tags: "love", mode: "any" },
        scrollTop: 40,
      }),
    );

    renderProvider(<SearchTutorialTargets />, {
      mainTutorialCompletedAt: 1,
    });

    expect(await screen.findByText("Text search")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Done" }));

    await waitFor(() => {
      expect(completeAdvancedSearchTutorial).toHaveBeenCalledWith({});
    });
    expect(readSearchWorkspaceState().params).toEqual({});
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/search",
      search: {},
      replace: true,
    });
  });
});
