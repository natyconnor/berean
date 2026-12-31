import type { HTMLAttributes, ReactNode } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STARTER_TAG_CATEGORIES } from "@/lib/starter-tags";
import { convexMock, LOADING } from "@/test/convex-mock";
import { tutorialStatus } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import { SettingsPage } from "./settings-page";

vi.mock("convex/react", () => import("@/test/convex-mock"));

const navigateMock = vi.fn();
const startTourMock = vi.fn();
const setCategoryColor = convexMock.mutation(
  api.userSettings.setStarterTagCategoryColor,
);
const seedDevChapterNotes = convexMock.mutation(api.seed.seedDevChapterNotes);
const resetHint = convexMock.mutation(api.onboarding.resetHint);
const addMany = convexMock.mutation(api.tags.addMany);
const toastError = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({ toast: { error: toastError } }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: ReactNode;
  } & HTMLAttributes<HTMLAnchorElement>) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      ...props
    }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) => (
      <div {...props}>{children}</div>
    ),
  },
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("@/components/year-in-review/use-year-in-review-access", () => ({
  useAvailableYears: () => undefined,
}));

vi.mock("@/components/settings/import-export-section", () => ({
  ImportExportSection: () => <div data-testid="import-export-section" />,
}));

vi.mock("@/components/tutorial/tutorial-context", () => ({
  useTutorial: () => ({
    startTour: startTourMock,
    isFocusModeTutorialComplete: true,
  }),
}));

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    backPassageId: "John-3",
  }),
}));

describe("SettingsPage", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    startTourMock.mockReset();
    toastError.mockReset();
    convexMock.query(api.tags.listCatalog).mockReturnValue([]);
    convexMock
      .query(api.userSettings.getTutorialStatus)
      .mockReturnValue(tutorialStatus());
    convexMock.query(api.adminStats.isAllowed).mockReturnValue(false);
  });

  it("runs the dev seed mutation and renders the returned summary", async () => {
    const user = userEvent.setup();
    seedDevChapterNotes.mockResolvedValue({
      seed: 42,
      selectedChapters: 50,
      heavyChapters: 10,
      notesCreated: 500,
      verseRefsCreated: 250,
      linksCreated: 500,
      testamentDistribution: { ot: 30, nt: 20 },
      cleanup: {
        notesDeleted: 12,
        linksDeleted: 12,
      },
      usedTags: ["faith", "love"],
    });

    renderWithProviders(<SettingsPage />);

    await user.click(
      screen.getByRole("button", { name: /generate dev test notes/i }),
    );

    expect(seedDevChapterNotes).toHaveBeenCalledWith({
      confirmReplace: true,
    });
    expect(
      screen.getByText((_, element) => {
        return (
          element?.tagName.toLowerCase() === "p" &&
          (element.textContent ?? "").includes("Seed 42 complete.")
        );
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/notes created:/i)).toBeInTheDocument();
    expect(screen.getAllByText("500")).toHaveLength(2);
    expect(screen.getByText(/starter tags used:/i)).toBeInTheDocument();
  });

  it("says why the dev seed was refused", async () => {
    const user = userEvent.setup();
    seedDevChapterNotes.mockRejectedValue(
      new ConvexError("Sample data is off on this deployment."),
    );

    renderWithProviders(<SettingsPage />);
    await user.click(
      screen.getByRole("button", { name: /generate dev test notes/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sample data is off on this deployment.",
    );
  });

  it("shows Berean for Mac just above the legal links, only in the Mac app", () => {
    const { unmount } = renderWithProviders(<SettingsPage />);
    expect(
      screen.queryByRole("heading", { name: "Berean for Mac" }),
    ).toBeNull();
    unmount();

    // A shell from before the version bridge: still no card.
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    const oldShell = renderWithProviders(<SettingsPage />);
    expect(
      screen.queryByRole("heading", { name: "Berean for Mac" }),
    ).toBeNull();
    oldShell.unmount();

    window.bereanDesktop = {
      isDesktop: true,
      platform: "darwin",
      shellVersion: "1.0.2",
    };
    renderWithProviders(<SettingsPage />);
    const card = screen
      .getByRole("heading", { name: "Berean for Mac" })
      .closest("section");
    expect(card).toHaveTextContent("Version 1.0.2");
    expect(card?.nextElementSibling).toContainElement(
      screen.getByRole("link", { name: "Privacy Policy" }),
    );
    delete window.bereanDesktop;
  });

  it("offers Download for Mac first, only on a Mac in the browser", () => {
    const userAgent = vi.spyOn(window.navigator, "userAgent", "get");
    const downloadLink = () =>
      screen.queryByRole("link", { name: "Download for Mac" });

    userAgent.mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    );
    const mac = renderWithProviders(<SettingsPage />);
    const row = downloadLink()?.closest("section");
    expect(downloadLink()).toHaveAttribute("href", "/download");
    expect(row?.nextElementSibling).toBe(
      screen.getByTestId("import-export-section"),
    );
    mac.unmount();

    // Inside the Mac app: no row, just the existing update card.
    window.bereanDesktop = {
      isDesktop: true,
      platform: "darwin",
      shellVersion: "1.0.2",
    };
    const app = renderWithProviders(<SettingsPage />);
    expect(downloadLink()).toBeNull();
    expect(screen.getByText("Version 1.0.2")).toBeInTheDocument();
    app.unmount();
    delete window.bereanDesktop;

    userAgent.mockReturnValue(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    );
    renderWithProviders(<SettingsPage />);
    expect(downloadLink()).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Berean for Mac" }),
    ).toBeNull();
    userAgent.mockRestore();
  });

  describe("category colors", () => {
    const [first, second] = STARTER_TAG_CATEGORIES;

    function renderAndPick(...picks: Array<[categoryId: string, hex: string]>) {
      const page = renderWithProviders(<SettingsPage />);
      for (const [categoryId, value] of picks) {
        const input = page.container.querySelector(
          `#category-color-${categoryId}`,
        );
        fireEvent.change(input as Element, { target: { value } });
      }
      return page;
    }

    beforeEach(() => {
      setCategoryColor.mockResolvedValue({ categoryColors: {} });
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("saves only the last color, half a second after the last change", () => {
      renderAndPick([first.id, "#111111"], [first.id, "#222222"]);
      vi.advanceTimersByTime(499);
      expect(setCategoryColor).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(setCategoryColor.mock.calls).toEqual([
        [{ categoryId: first.id, color: "#222222" }],
      ]);
    });

    it("keeps showing a color still waiting when another one is saved", async () => {
      const status = convexMock.query(api.userSettings.getTutorialStatus);
      const page = renderAndPick([first.id, "#111111"]);
      vi.advanceTimersByTime(400);
      const secondInput = page.container.querySelector(
        `#category-color-${second.id}`,
      );
      fireEvent.change(secondInput as Element, {
        target: { value: "#333333" },
      });

      // The first save lands, and the server's colors come back without the
      // second.
      status.mockReturnValue({
        ...tutorialStatus(),
        categoryColors: { [first.id]: "#111111" },
      });
      await act(() => vi.advanceTimersByTimeAsync(100));
      page.rerender(<SettingsPage />);

      expect(setCategoryColor).toHaveBeenCalledTimes(1);
      expect(secondInput).toHaveValue("#333333");
    });

    it("says so and goes back to the saved color when a save fails", async () => {
      setCategoryColor.mockRejectedValue(new Error("[CONVEX M] Server Error"));
      const page = renderAndPick([first.id, "#111111"]);
      const input = page.container.querySelector(`#category-color-${first.id}`);
      expect(input).toHaveValue("#111111");

      await act(() => vi.advanceTimersByTimeAsync(500));

      expect(toastError).toHaveBeenCalledWith(
        "Couldn't save that color. Please try again.",
      );
      expect(input).not.toHaveValue("#111111");
    });

    it("saves colors still waiting when the page is left, once", () => {
      const page = renderAndPick(
        [first.id, "#111111"],
        [first.id, "#222222"],
        [second.id, "#333333"],
      );
      page.unmount();
      vi.advanceTimersByTime(1000);
      expect(setCategoryColor.mock.calls).toEqual([
        [{ categoryId: first.id, color: "#222222" }],
        [{ categoryId: second.id, color: "#333333" }],
      ]);
    });

    it("saves a color still waiting when the tab closes, once", () => {
      const page = renderAndPick([first.id, "#111111"]);
      window.dispatchEvent(new Event("pagehide"));
      expect(setCategoryColor.mock.calls).toEqual([
        [{ categoryId: first.id, color: "#111111" }],
      ]);
      page.unmount();
      vi.advanceTimersByTime(1000);
      expect(setCategoryColor).toHaveBeenCalledTimes(1);
    });
  });

  it("resets the Memory welcome explainer with the other feature hints", async () => {
    const user = userEvent.setup();
    resetHint.mockResolvedValue(null);

    renderWithProviders(<SettingsPage />);
    await user.click(
      screen.getByRole("button", { name: "Reset feature hints" }),
    );

    await waitFor(() => {
      expect(resetHint).toHaveBeenCalledWith({
        hintId: "memory-first-open-explainer",
      });
    });
  });

  it("says so when the hints can't be reset", async () => {
    const user = userEvent.setup();
    resetHint.mockRejectedValue(new Error("[CONVEX M] Server Error"));

    renderWithProviders(<SettingsPage />);
    const button = screen.getByRole("button", { name: "Reset feature hints" });
    await user.click(button);

    expect(toastError).toHaveBeenCalledWith(
      "Couldn't reset the hints. Please try again.",
    );
    expect(button).toBeEnabled();
  });

  it("says why a tag change was refused, then lets it be tried again", async () => {
    const user = userEvent.setup();
    addMany.mockRejectedValue(new ConvexError("You have too many tags."));

    renderWithProviders(<SettingsPage />);
    const button = screen.getByRole("button", {
      name: "Add all starter tags",
    });
    await user.click(button);

    expect(toastError).toHaveBeenCalledWith("You have too many tags.");
    expect(button).toBeEnabled();
  });

  it("shows Admin stats above the legal links when the account is allowed (A1)", () => {
    convexMock.query(api.adminStats.isAllowed).mockReturnValue(true);
    renderWithProviders(<SettingsPage />);
    const link = screen.getByRole("link", { name: "Admin stats" });
    expect(link).toHaveAttribute("href", "/admin");
    expect(link.closest("section")?.nextElementSibling).toContainElement(
      screen.getByRole("link", { name: "Privacy Policy" }),
    );
  });

  it("hides Admin stats while access loads and for everyone else (A2)", () => {
    convexMock.query(api.adminStats.isAllowed).mockReturnValue(LOADING);
    const loading = renderWithProviders(<SettingsPage />);
    expect(screen.queryByRole("link", { name: "Admin stats" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Privacy Policy" }),
    ).toBeInTheDocument();
    loading.unmount();

    convexMock.query(api.adminStats.isAllowed).mockReturnValue(false);
    renderWithProviders(<SettingsPage />);
    expect(screen.queryByRole("link", { name: "Admin stats" })).toBeNull();
  });
});
