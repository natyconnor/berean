import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { StagedOnboardingContext } from "@/components/tutorial/staged-onboarding-context";
import { SEARCH_MIN_NOTES_TOTAL } from "@/lib/staged-onboarding-thresholds";
import { TabBar } from "./tab-bar";

function StagedOnboardingTestProvider({ children }: { children: ReactNode }) {
  return (
    <StagedOnboardingContext.Provider
      value={{
        milestones: {
          // Above the Search threshold so the toolbar search button is revealed.
          notesCount: SEARCH_MIN_NOTES_TOTAL,
          taggedNotesCount: 0,
          distinctTagCount: 0,
          heartsCount: 0,
          hasInlineVerseLink: false,
          hasExplicitVerseLink: false,
          starterTagCount: 0,
          customTagCount: 0,
        },
        isHintCompleted: () => false,
        isHintDismissed: () => false,
        isHintShown: () => false,
        isHintDisplayActive: () => false,
        requestHintDisplay: () => {},
        releaseHintDisplay: () => {},
        markShown: () => {},
        complete: () => {},
        dismiss: () => {},
      }}
    >
      {children}
    </StagedOnboardingContext.Provider>
  );
}

const mocks = vi.hoisted(() => ({
  closeTab: vi.fn(),
  navigate: vi.fn(),
  setActiveTab: vi.fn(),
  signOut: vi.fn(),
  useLocation: vi.fn(() => ({ pathname: "/passage/John-1" })),
  availableYears: undefined as number[] | undefined,
  yearState: undefined as
    { modalDismissed: boolean; opened: boolean } | undefined,
}));
let triggerResize: (() => void) | undefined;

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    tabs: [{ id: "john-1", passageId: "John-1", label: "John 1" }],
    activeTabId: "john-1",
    setActiveTab: mocks.setActiveTab,
    closeTab: mocks.closeTab,
  }),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({
    signOut: mocks.signOut,
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    ...props
  }: {
    children: ReactNode;
    to: string;
    search?: { year?: number };
  }) => (
    <a
      href={search?.year != null ? `${to}?year=${search.year}` : to}
      {...props}
    >
      {children}
    </a>
  ),
  useLocation: mocks.useLocation,
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/components/year-in-review/use-year-in-review-access", () => ({
  useAvailableYears: () => mocks.availableYears,
  useYearInReviewState: () => mocks.yearState,
}));

vi.mock("./tab-item", () => ({
  TabItem: ({ tab }: { tab: { label: string } }) => (
    <button>{tab.label}</button>
  ),
}));

vi.mock("./theme-dropdown", () => ({
  ThemeDropdown: () => <div data-testid="theme-dropdown" />,
}));

vi.mock("@/components/notes/search-dialog", () => ({
  SearchDialog: () => null,
}));

vi.mock("@/components/bible/passage-navigator", () => ({
  PassageNavigator: ({ trigger }: { trigger: ReactNode }) => <>{trigger}</>,
}));

describe("TabBar", () => {
  beforeEach(() => {
    mocks.closeTab.mockReset();
    mocks.navigate.mockReset();
    mocks.setActiveTab.mockReset();
    mocks.signOut.mockReset();
    mocks.useLocation.mockReturnValue({ pathname: "/passage/John-1" });
    mocks.availableYears = undefined;
    mocks.yearState = undefined;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 13, 12));
    triggerResize = undefined;
    Object.defineProperty(window.navigator, "platform", {
      configurable: true,
      value: "MacIntel",
    });
    vi.stubGlobal(
      "ResizeObserver",
      class ResizeObserver {
        constructor(callback: ResizeObserverCallback) {
          triggerResize = () => callback([], this);
        }
        disconnect() {}
        observe() {}
        unobserve() {}
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("gates the search toolbar button behind its reveal", () => {
    // No staged-onboarding provider → no milestones → search stays hidden.
    const { unmount } = render(
      <TooltipProvider delayDuration={0}>
        <TabBar />
      </TooltipProvider>,
    );

    expect(
      screen.queryByRole("link", { name: "Open search workspace" }),
    ).toBeNull();
    unmount();

    render(
      <StagedOnboardingTestProvider>
        <TooltipProvider delayDuration={0}>
          <TabBar />
        </TooltipProvider>
      </StagedOnboardingTestProvider>,
    );

    expect(
      screen.getByRole("link", { name: "Open search workspace" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["a Mac, where Option+W types ∑", { key: "∑", code: "KeyW" }],
    ["other keyboards", { key: "w", code: "KeyW" }],
  ])("closes the active tab with Alt+W on %s", (_name, key) => {
    render(
      <TooltipProvider delayDuration={0}>
        <TabBar />
      </TooltipProvider>,
    );

    fireEvent.keyDown(document, { ...key, altKey: true });

    expect(mocks.closeTab.mock.calls).toEqual([["john-1"]]);
  });

  it("pins the new-tab action beside app actions when the tabs overflow", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <TabBar />
      </TooltipProvider>,
    );

    const tabRegion = screen.getByRole("region", {
      name: "Open passage tabs",
    });
    const viewport = tabRegion.querySelector(
      '[data-slot="scroll-area-viewport"]',
    );
    if (!viewport) throw new Error("Expected the tab scroll viewport");
    Object.defineProperties(viewport, {
      clientWidth: { configurable: true, value: 400 },
      scrollWidth: { configurable: true, value: 800 },
    });

    act(() => triggerResize?.());

    const appActions = screen.getByRole("toolbar", { name: "App actions" });
    expect(
      screen.getByRole("button", {
        name: "Open a new tab to a Bible chapter",
      }),
    ).toBe(appActions.firstElementChild);
  });

  it("opens settings with ctrl-comma", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <TabBar />
      </TooltipProvider>,
    );

    fireEvent.keyDown(document, { key: ",", ctrlKey: true });

    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/settings" });
  });

  describe("update arrow", () => {
    const webUpdate = { buildId: "build-2", refresh: vi.fn() };

    afterEach(() => {
      delete window.bereanDesktop;
    });

    it("sits between Search and Settings in the Mac app", () => {
      window.bereanDesktop = { isDesktop: true, platform: "darwin" };
      render(
        <StagedOnboardingTestProvider>
          <TooltipProvider delayDuration={0}>
            <TabBar webUpdate={webUpdate} />
          </TooltipProvider>
        </StagedOnboardingTestProvider>,
      );

      const actions = Array.from(
        screen
          .getByRole("toolbar", { name: "App actions" })
          .querySelectorAll("a, button"),
        (element) => element.getAttribute("aria-label"),
      );
      expect(actions.slice(0, 3)).toEqual([
        "Open search workspace",
        "Update ready",
        "Open settings",
      ]);
    });

    it("keeps Year in Review between the update arrow and Settings", () => {
      window.bereanDesktop = { isDesktop: true, platform: "darwin" };
      mocks.availableYears = [2026];
      mocks.yearState = { modalDismissed: false, opened: false };
      render(
        <StagedOnboardingTestProvider>
          <TooltipProvider delayDuration={0}>
            <TabBar webUpdate={webUpdate} />
          </TooltipProvider>
        </StagedOnboardingTestProvider>,
      );

      const actions = Array.from(
        screen
          .getByRole("toolbar", { name: "App actions" })
          .querySelectorAll("a, button"),
        (element) => element.getAttribute("aria-label"),
      );
      expect(actions.slice(0, 4)).toEqual([
        "Open search workspace",
        "Update ready",
        "Your 2026 in the Word",
        "Open settings",
      ]);
    });

    it("never shows on the website", () => {
      render(
        <TooltipProvider delayDuration={0}>
          <TabBar webUpdate={webUpdate} />
        </TooltipProvider>,
      );
      expect(
        screen.queryByRole("button", { name: /^Update ready/ }),
      ).toBeNull();
    });
  });

  describe("Year in Review icon", () => {
    function renderBar() {
      return render(
        <StagedOnboardingTestProvider>
          <TooltipProvider delayDuration={0}>
            <TabBar />
          </TooltipProvider>
        </StagedOnboardingTestProvider>,
      );
    }

    it("hides while years are loading and when the active year is empty", () => {
      const loading = renderBar();
      expect(
        screen.queryByRole("link", { name: "Your 2026 in the Word" }),
      ).toBeNull();
      loading.unmount();

      mocks.availableYears = [2025];
      mocks.yearState = { modalDismissed: false, opened: false };
      renderBar();
      expect(
        screen.queryByRole("link", { name: "Your 2026 in the Word" }),
      ).toBeNull();
    });

    it("sits immediately left of Settings and glows until that year is opened", () => {
      mocks.availableYears = [2026];
      mocks.yearState = { modalDismissed: false, opened: false };
      renderBar();
      const actions = Array.from(
        screen
          .getByRole("toolbar", { name: "App actions" })
          .querySelectorAll("a, button"),
        (element) => element.getAttribute("aria-label"),
      );
      const yearInReview = actions.indexOf("Your 2026 in the Word");
      expect(yearInReview).toBeGreaterThan(-1);
      expect(actions[yearInReview + 1]).toBe("Open settings");
      const link = screen.getByRole("link", { name: "Your 2026 in the Word" });
      expect(link).toHaveAttribute("href", "/year-in-review?year=2026");
      expect(link.querySelector(".year-in-review-breathe")).not.toBeNull();
    });

    it("drops the glow after the year is opened and underlines on the recap", () => {
      mocks.availableYears = [2026];
      mocks.yearState = { modalDismissed: true, opened: true };
      const opened = renderBar();
      const link = screen.getByRole("link", { name: "Your 2026 in the Word" });
      expect(link.querySelector(".year-in-review-breathe")).toBeNull();
      expect(link).not.toHaveAttribute("aria-current", "page");
      opened.unmount();

      mocks.useLocation.mockReturnValue({ pathname: "/year-in-review" });
      renderBar();
      const current = screen.getByRole("link", {
        name: "Your 2026 in the Word",
      });
      expect(current).toHaveAttribute("aria-current", "page");
      expect(current.querySelector(".year-in-review-breathe")).toBeNull();
      expect(current.className).toMatch(/border-b-primary/);
    });

    it("keeps the active year glowing after a different year was opened", () => {
      mocks.availableYears = [2026, 2025];
      mocks.yearState = { modalDismissed: false, opened: false };
      renderBar();
      expect(
        screen
          .getByRole("link", { name: "Your 2026 in the Word" })
          .querySelector(".year-in-review-breathe"),
      ).not.toBeNull();
    });

    it("hides on Jan 15 even when the year has activity", () => {
      vi.setSystemTime(new Date(2027, 0, 15, 12));
      mocks.availableYears = [2026];
      mocks.yearState = { modalDismissed: false, opened: false };
      renderBar();
      expect(
        screen.queryByRole("link", { name: "Your 2026 in the Word" }),
      ).toBeNull();
    });

    it("keeps a still glow under prefers-reduced-motion", () => {
      const css = readFileSync(resolve("src/index.css"), "utf8");
      expect(css).toMatch(/@keyframes year-in-review-breathe/);
      expect(css).toMatch(
        /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.year-in-review-breathe \{[\s\S]*animation: none;[\s\S]*opacity: 1;[\s\S]*transform: scale\(1\);/,
      );
    });
  });
});
