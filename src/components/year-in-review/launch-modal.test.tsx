import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { YearInReviewLaunchModal } from "./launch-modal";

const mocks = vi.hoisted(() => ({
  availableYears: undefined as number[] | undefined,
  yearState: undefined as
    { modalDismissed: boolean; opened: boolean } | undefined,
  dismissModal: vi.fn(),
  markOpened: vi.fn(),
  navigate: vi.fn(),
  pathname: "/passage/John-1",
  activeTour: null as string | null,
}));

vi.mock("./use-year-in-review-access", () => ({
  useAvailableYears: () => mocks.availableYears,
  useYearInReviewState: () => mocks.yearState,
  useYearInReviewMutations: () => ({
    dismissModal: mocks.dismissModal,
    markOpened: mocks.markOpened,
  }),
}));

vi.mock("@/components/tutorial/tutorial-context", () => ({
  useOptionalTutorial: () => ({ activeTour: mocks.activeTour }),
}));

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: mocks.pathname }),
  useNavigate: () => mocks.navigate,
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

function renderModal() {
  return render(
    <TooltipProvider delayDuration={0}>
      <YearInReviewLaunchModal />
    </TooltipProvider>,
  );
}

describe("YearInReviewLaunchModal", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 13, 12));
    mocks.availableYears = [2026];
    mocks.yearState = { modalDismissed: false, opened: false };
    mocks.dismissModal.mockReset();
    mocks.markOpened.mockReset();
    mocks.navigate.mockReset();
    mocks.pathname = "/passage/John-1";
    mocks.activeTour = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows once with focus on See my {year}", async () => {
    renderModal();
    expect(
      screen.getByRole("heading", { name: "Your 2026 in the Word" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Look back at your notes, highlights and Memory practice from this year.",
      ),
    ).toBeInTheDocument();
    const cta = screen.getByRole("button", { name: "See my 2026" });
    await waitFor(() => expect(cta).toHaveFocus());
  });

  it("opens the recap from the CTA and marks the year opened", async () => {
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "See my 2026" }));
    expect(mocks.markOpened).toHaveBeenCalledWith({ year: 2026 });
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/year-in-review",
      search: { year: 2026 },
    });
    expect(mocks.dismissModal).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Your 2026 in the Word" }),
      ).not.toBeInTheDocument(),
    );
  });

  it.each([
    {
      name: "Not now",
      act: () =>
        fireEvent.click(screen.getByRole("button", { name: "Not now" })),
    },
    {
      name: "Close",
      act: () => fireEvent.click(screen.getByRole("button", { name: "Close" })),
    },
    {
      name: "Escape",
      act: () => fireEvent.keyDown(document, { key: "Escape" }),
    },
  ])("dismisses via $name", async ({ act }) => {
    renderModal();
    expect(
      screen.getByRole("heading", { name: "Your 2026 in the Word" }),
    ).toBeInTheDocument();
    act();
    expect(mocks.dismissModal).toHaveBeenCalledWith({ year: 2026 });
    expect(mocks.markOpened).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Your 2026 in the Word" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("dismisses via the backdrop", async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(document.querySelector('[data-slot="dialog-overlay"]')!);
    expect(mocks.dismissModal).toHaveBeenCalledWith({ year: 2026 });
  });

  it("stays hidden outside the Dec 1–Jan 14 season", () => {
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden while years or state are loading", () => {
    mocks.availableYears = undefined;
    const loadingYears = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    loadingYears.unmount();

    mocks.availableYears = [2026];
    mocks.yearState = undefined;
    renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden for an empty year, on the recap, after dismiss, and during a tour", () => {
    mocks.availableYears = [2025];
    const empty = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    empty.unmount();

    mocks.availableYears = [2026];
    mocks.pathname = "/year-in-review";
    const onPage = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    onPage.unmount();
    mocks.pathname = "/passage/John-1";

    mocks.yearState = { modalDismissed: true, opened: false };
    const dismissed = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    dismissed.unmount();

    mocks.yearState = { modalDismissed: false, opened: false };
    mocks.activeTour = "main";
    const firstTour = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    firstTour.unmount();

    mocks.activeTour = "focusMode";
    renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can appear after a replayed tour ends", () => {
    mocks.activeTour = "main";
    const { rerender } = renderModal();
    expect(screen.queryByRole("dialog")).toBeNull();
    mocks.activeTour = null;
    rerender(
      <TooltipProvider delayDuration={0}>
        <YearInReviewLaunchModal />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole("heading", { name: "Your 2026 in the Word" }),
    ).toBeInTheDocument();
  });
});
