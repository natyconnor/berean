import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  dismissLearnPackForToday,
  learnDismissDayKey,
} from "@/lib/learn-dismissed-packs";
import { DAY_MS } from "@/lib/memory-scheduler";
import { convexMock, LOADING } from "@/test/convex-mock";
import { packGoal, passageGoal, todayModel } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TodayPage } from "./today-page";

/** Monday, Oct 12, 2026. */
const NOW = Date.UTC(2026, 9, 12, 18);

type MemorizeStatus = FunctionReturnType<typeof api.verseMemory.memorizeStatus>;

const todayQuery = convexMock.query(api.memoryHome.today);
const listNotMemorizing = convexMock.query(api.savedVerses.listNotMemorizing);
const memorizeStatus = convexMock.query(api.verseMemory.memorizeStatus);
const memorizeStatuses = convexMock.query(api.verseMemory.memorizeStatuses);
const reviewActivity = convexMock.query(api.verseMemory.reviewActivity);

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  openSheet: vi.fn(),
  start: vi.fn(),
  toastError: vi.fn(),
  esvRefs: [] as { book: string; chapter: number }[],
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/hooks/use-memorize-start", () => ({
  useMemorizeStart: () => ({ start: mocks.start, pending: false }),
  memorizeStartHref: (
    destination: {
      span: {
        book: string;
        chapter: number;
        startVerse: number;
        endVerse: number;
      };
    },
    returnTo: string,
  ) =>
    `/memory/learn?book=${destination.span.book}&chapter=${destination.span.chapter}&startVerse=${destination.span.startVerse}&endVerse=${destination.span.endVerse}&return=${encodeURIComponent(returnTo)}`,
}));

vi.mock("@/components/memory/memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: mocks.openSheet }),
}));

vi.mock("@/hooks/use-esv-reference", () => ({
  useEsvReference: (
    ref: {
      book: string;
      chapter: number;
      startVerse: number;
      endVerse: number;
    } | null,
  ) => {
    if (ref) mocks.esvRefs.push(ref);
    return {
      data: ref
        ? {
            canonical: ref.book,
            copyright: "ESV",
            verses: [
              {
                number: ref.startVerse,
                text: `${ref.book} ${ref.chapter}:${ref.startVerse}–${ref.endVerse} verse text.`,
              },
            ],
          }
        : null,
      loading: false,
      error: null,
    };
  },
}));

vi.mock("@/hooks/use-live-now", () => ({ useLiveNow: () => NOW }));
vi.mock("@/lib/viewer-timezone", () => ({ getViewerTimeZone: () => "UTC" }));
vi.mock("@/lib/preview-test-tools", () => ({
  isPreviewTestToolsEnabled: () => false,
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: mocks.toastError },
}));

function activity({
  practicedDaysAgo = [0, 2],
  answers = 12,
}: { practicedDaysAgo?: number[]; answers?: number } = {}) {
  const days = 30;
  return {
    heatmap: Array.from({ length: days }, (_, index) => ({
      dayStart: NOW - (days - 1 - index) * DAY_MS,
      count: practicedDaysAgo.includes(days - 1 - index) ? 3 : 0,
    })),
    trend: Array.from({ length: days }, (_, index) => {
      const daysAgo = days - 1 - index;
      const count =
        daysAgo === 0
          ? Math.ceil(answers / 2)
          : daysAgo === 2
            ? Math.floor(answers / 2)
            : 0;
      return {
        dayStart: NOW - daysAgo * DAY_MS,
        average: count > 0 ? (daysAgo === 0 ? 98 : 94) : null,
        count,
      };
    }),
  };
}

const WORK_TODAY = todayModel({
  state: "work",
  counts: { learningVerses: 4, passageSessions: 1, reviews: 5 },
  nextReviewAt: NOW + DAY_MS,
  hasAnythingMemorized: true,
  totalInMemory: 17,
  statusCounts: { learning: 9, memorized: 8, mastered: 0 },
  goals: [passageGoal(NOW), packGoal(NOW)],
});

const CAUGHT_UP_TODAY = todayModel({
  ...WORK_TODAY,
  state: "caughtUp",
  counts: { learningVerses: 0, passageSessions: 0, reviews: 0 },
  doneToday: { learningSteps: 4, reviews: 5 },
  startedToday: true,
  goals: [
    passageGoal(NOW, {
      hasWorkToday: false,
      todayStep: null,
      nextDueAt: NOW + DAY_MS,
      lastPracticedAt: NOW - 60_000,
    }),
    packGoal(NOW, {
      hasWorkToday: false,
      reviewsDue: [],
      nextDueAt: NOW + 6 * DAY_MS,
      lastPracticedAt: NOW - 60_000,
    }),
  ],
});

const FIRST_RUN_TODAY = todayModel({ state: "firstRun" });

function heart(
  id: string,
  book: string,
  chapter: number,
  startVerse: number,
  endVerse = startVerse,
) {
  return {
    savedVerseId: id as Id<"savedVerses">,
    verseRefId: `ref-${id}` as Id<"verseRefs">,
    book,
    chapter,
    startVerse,
    endVerse,
    createdAt: NOW - DAY_MS,
    inMemory: false,
  };
}

const HEARTS = [
  heart("h1", "Philippians", 4, 6, 7),
  heart("h2", "Isaiah", 40, 31),
  heart("h3", "Micah", 6, 8),
  heart("h4", "Psalms", 1, 2),
  heart("h5", "Romans", 12, 2),
  heart("h6", "Joshua", 1, 9),
];

function renderPage() {
  return renderWithProviders(<TodayPage />);
}

function primaryButtons(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>('[data-variant="default"]'),
  );
}

beforeEach(() => {
  localStorage.clear();
  mocks.navigate.mockReset();
  mocks.openSheet.mockReset();
  mocks.start.mockReset();
  mocks.toastError.mockReset();
  mocks.esvRefs.length = 0;
  convexMock
    .mutation(api.passageMemory.ensureDueBackfill)
    .mockResolvedValue(null);
  reviewActivity.mockReturnValue(activity());
  convexMock.query(api.verseMemory.reviewForecast).mockReturnValue(LOADING);
  listNotMemorizing.mockReturnValue([]);
  memorizeStatus.mockReturnValue({ state: "none", allHearted: false });
  memorizeStatuses.mockReturnValue(LOADING);
});

describe("TodayPage", () => {
  it("drops a passage set aside today from Today's to-dos", () => {
    dismissLearnPackForToday("psalm16", learnDismissDayKey(NOW));
    todayQuery.mockReturnValue({
      ...WORK_TODAY,
      counts: { learningVerses: 0, passageSessions: 1, reviews: 0 },
      goals: [passageGoal(NOW)],
    });
    renderPage();

    expect(
      screen.getByRole("heading", { name: /All caught up/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Start today|Continue/ }),
    ).not.toBeInTheDocument();
  });

  it("has exactly one primary button, Start today, when there is work", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    const { container } = renderPage();

    const primary = primaryButtons(container);
    expect(primary).toHaveLength(1);
    expect(primary[0]).toHaveTextContent("Start today · about 24 min");
    expect(primary[0]).toHaveAttribute(
      "href",
      "/memory/today?return=%2Fmemory",
    );

    expect(
      screen.getByRole("heading", { name: "5 to learn · 5 to review" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("New learning first, then reviews."),
    ).toBeInTheDocument();
    expect(screen.getByText("Today · Monday, Oct 12")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Only learning · 5" }),
    ).toHaveAttribute("href", "/memory/today?only=learning&return=%2Fmemory");
    expect(
      screen.getByRole("link", { name: "Only reviews · 5" }),
    ).toHaveAttribute("href", "/memory/today?only=review&return=%2Fmemory");
    expect(
      screen.getByRole("link", { name: "Extra practice" }),
    ).toHaveAttribute("href", "/memory/practice?return=%2Fmemory");
    expect(screen.queryByText(/Practice\s+all/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/change your schedule/)).not.toBeInTheDocument();
  });

  it("opens Your progress and Your verses from their doorway cards", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    expect(
      screen.getByRole("link", {
        name: "Your progress: Practiced 2 of the last 14 days · 96% accuracy",
      }),
    ).toHaveAttribute("href", "/memory?panel=progress");
    expect(
      screen.getByRole("link", {
        name: "Your verses: 17 verses, 10 due today",
      }),
    ).toHaveAttribute("href", "/memory?panel=verses");
  });

  it("names the streak on Your progress once it's 2+ days", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    reviewActivity.mockReturnValue(activity({ practicedDaysAgo: [0, 1] }));
    renderPage();

    expect(
      screen.getByRole("link", {
        name: "Your progress: 2-day streak · 96% accuracy",
      }),
    ).toBeInTheDocument();
  });

  it("leaves accuracy out until there are five answers", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    reviewActivity.mockReturnValue(
      activity({ practicedDaysAgo: [0], answers: 4 }),
    );
    renderPage();

    expect(
      screen.getByRole("link", {
        name: "Your progress: Practiced 1 of the last 14 days",
      }),
    ).toBeInTheDocument();
  });

  it("keeps the planned keyboard order from Start today to Make your own pack", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    const { container } = renderPage();

    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>("a[href], button, input"),
    );
    const position = (element: HTMLElement) => {
      const index = focusables.indexOf(element);
      expect(index).toBeGreaterThanOrEqual(0);
      return index;
    };
    const order = [
      screen.getByRole("link", { name: /^Start today/ }),
      screen.getByRole("link", { name: "Only learning · 5" }),
      screen.getByRole("link", { name: "Only reviews · 5" }),
      screen.getByRole("link", { name: "Extra practice" }),
      screen.getByRole("link", { name: /^Your progress/ }),
      screen.getByRole("link", { name: /^Your verses/ }),
      screen.getByRole("link", { name: "Psalm 16" }),
      screen.getByRole("link", { name: "Continue · 7 min" }),
      screen.getByRole("link", { name: "Merced Team" }),
      screen.getByRole("link", { name: "Review 2 · 2 min" }),
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      screen.getByRole("button", { name: /^Psalm 23/ }),
      screen.getByRole("link", { name: /Make your own pack/ }),
    ].map(position);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("counts due passage sessions in Only learning", () => {
    todayQuery.mockReturnValue({
      ...WORK_TODAY,
      counts: { learningVerses: 0, passageSessions: 2, reviews: 3 },
    });
    renderPage();

    expect(
      screen.getByRole("link", { name: "Only learning · 2" }),
    ).toHaveAttribute("href", "/memory/today?only=learning&return=%2Fmemory");
    expect(
      screen.getByRole("link", { name: "Only reviews · 3" }),
    ).toHaveAttribute("href", "/memory/today?only=review&return=%2Fmemory");
  });

  it("hides Only learning when there are no reviews", () => {
    todayQuery.mockReturnValue({
      ...WORK_TODAY,
      counts: { learningVerses: 3, passageSessions: 1, reviews: 0 },
    });
    renderPage();

    expect(
      screen.queryByRole("link", { name: /^Only learning/ }),
    ).not.toBeInTheDocument();
  });

  it("switches the primary button to Continue after starting today", () => {
    todayQuery.mockReturnValue({
      ...WORK_TODAY,
      counts: { learningVerses: 0, passageSessions: 0, reviews: 3 },
      doneToday: { learningSteps: 2, reviews: 0 },
      startedToday: true,
    });
    const { container } = renderPage();

    const primary = primaryButtons(container);
    expect(primary).toHaveLength(1);
    expect(primary[0]).toHaveTextContent("Continue · about 3 min");
    expect(
      screen.getByText("2 learning steps done today."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^Only reviews/ }),
    ).not.toBeInTheDocument();
  });

  it("shows the all caught up reward with no primary or disabled button", () => {
    todayQuery.mockReturnValue(CAUGHT_UP_TODAY);
    const { container } = renderPage();

    expect(primaryButtons(container)).toHaveLength(0);
    expect(
      container.querySelectorAll("button:disabled, [aria-disabled='true']"),
    ).toHaveLength(0);
    expect(
      screen.getByRole("heading", {
        name: "All caught up · next review tomorrow",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("4 learning steps and 5 reviews done today."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Memorize something new" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Extra practice" }),
    ).toHaveAttribute("data-variant", "outline");
    expect(
      screen.getByRole("link", {
        name: "Your verses: 17 verses, all done today",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Done today")).toHaveLength(2);
    expect(screen.queryByText(/change your schedule/)).not.toBeInTheDocument();
  });

  it("shows the first-run invitation with no goal grid, doorways, or stats", () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    const { container } = renderPage();

    const primary = primaryButtons(container);
    expect(primary).toHaveLength(1);
    expect(primary[0]).toHaveTextContent("Try one verse · about 3 min");
    expect(
      screen.getByRole("heading", {
        name: "What do you want to memorize first?",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Learn it in a few short days, then quick reviews keep it.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "What you're memorizing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^Your progress/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^Your verses/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Or find something to memorize" }),
    ).toBeInTheDocument();

    const chips = within(screen.getByRole("list", { name: "Suggestions" }));
    expect(
      chips.getByRole("button", { name: /^Psalm 23/ }),
    ).toBeInTheDocument();
    expect(
      chips.queryByRole("button", { name: /^John 3:16/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Make your own pack/ }),
    ).toHaveAttribute("href", "/memory/new");
    expect(
      screen.queryByRole("heading", { name: "Start with a verse you love" }),
    ).not.toBeInTheDocument();
  });

  it("starts John 3:16 from Try one verse and opens its first step", async () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    const span = { book: "John", chapter: 3, startVerse: 16, endVerse: 16 };
    mocks.start.mockResolvedValue({
      mode: "verse",
      destination: { kind: "verse", verseRefId: "john316", span },
      alreadyMemorizing: false,
    });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Try one verse · about 3 min" }),
    );

    expect(mocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "verse", span }),
    );
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        href: "/memory/learn?book=John&chapter=3&startVerse=16&endVerse=16&return=%2Fmemory",
      }),
    );
  });

  it("offers hearts on first run only when there are some", () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    listNotMemorizing.mockReturnValue(HEARTS.slice(0, 2));
    renderPage();

    expect(
      screen.getByRole("heading", { name: "Start with a verse you love" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Memorize Philippians 4:6–7" }),
    ).toBeInTheDocument();
  });

  it("opens the Memorize sheet for a valid search", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Psalm 23",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Memorize Psalm 23/ }),
    );

    expect(
      screen.getByText("6 verses · learn it in about 4 days"),
    ).toBeVisible();
    expect(mocks.openSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "chapters",
        book: "Psalms",
        startChapter: 23,
        presetId: "psalm-23",
      }),
    );
  });

  it("says when a search is not a reference", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Nowhere 99",
    );

    expect(
      await screen.findByText(
        "We couldn't find that reference. Try a book and chapter, like Psalm 23.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Memorize Nowhere/ }),
    ).not.toBeInTheDocument();
  });

  it("hides From your hearts when there are no hearts to offer", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    expect(
      screen.queryByRole("heading", { name: "From your hearts" }),
    ).not.toBeInTheDocument();
  });

  it("lists a few hearts, links to all of them, and filters by the search", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    listNotMemorizing.mockReturnValue(HEARTS);
    renderPage();

    const section = screen
      .getByRole("heading", { name: "From your hearts" })
      .closest("section");
    expect(section).not.toBeNull();
    const hearts = within(section as HTMLElement);
    expect(hearts.getAllByRole("listitem")).toHaveLength(4);
    expect(hearts.getByRole("link", { name: /See all \(6\)/ })).toHaveAttribute(
      "href",
      "/memory/hearts",
    );

    await userEvent.click(
      hearts.getByRole("button", { name: "Memorize Micah 6:8" }),
    );
    expect(mocks.openSheet).toHaveBeenCalledWith({
      kind: "spans",
      spans: [{ book: "Micah", chapter: 6, startVerse: 8, endVerse: 8 }],
    });

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Romans",
    );
    await waitFor(() =>
      expect(hearts.getAllByRole("listitem")).toHaveLength(1),
    );
    expect(hearts.getByRole("link", { name: "Romans 12:2" })).toHaveAttribute(
      "href",
      "/passage/Romans-12?startVerse=2&endVerse=2",
    );
  });

  it("hides suggestions already being memorized and fills in from the presets", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatuses.mockImplementation(({ targets }) =>
      targets.map(({ spans: [span] }): MemorizeStatus => {
        if (span?.book === "Psalms" && span.chapter === 23) {
          return {
            state: "memorizing",
            title: "Psalm 23",
            destination: { kind: "pack", packId: "p23" as Id<"packs"> },
            allHearted: true,
          };
        }
        if (span?.book === "John" && span.chapter === 3) {
          return {
            state: "partOf",
            title: "John 3",
            destination: { kind: "pack", packId: "j3" as Id<"packs"> },
            allHearted: true,
          };
        }
        if (span?.book === "Matthew" && span.chapter === 6) {
          return {
            state: "overlaps",
            title: "Matthew 6",
            destination: { kind: "pack", packId: "m6" as Id<"packs"> },
            allHearted: true,
          };
        }
        return { state: "none", allHearted: false };
      }),
    );
    renderPage();

    const list = screen.getByRole("list", { name: "Suggestions" });
    const chips = within(list);
    expect(chips.queryByText("Psalm 23")).not.toBeInTheDocument();
    expect(chips.queryByText("John 3:16")).not.toBeInTheDocument();
    expect(chips.queryByText("Memorizing")).not.toBeInTheDocument();
    expect(
      chips.getByRole("button", { name: "The Lord's Prayer Matt 6:9–13" }),
    ).toBeInTheDocument();
    expect(
      chips.getByRole("button", { name: "Psalm 8 9 verses" }),
    ).toBeInTheDocument();
    expect(
      chips.getByRole("button", { name: "Psalm 16 11 verses" }),
    ).toBeInTheDocument();

    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(9);
    expect(
      within(items[items.length - 1]).getByRole("link", {
        name: /100 Verses Every Christian/,
      }),
    ).toHaveAttribute(
      "href",
      "/memory/presets/100-verses-every-christian-should-know",
    );
    expect(
      screen.getByRole("link", { name: /More suggestions/ }),
    ).toHaveAttribute("href", "/memory/presets");
  });

  it("shows the curated suggestions while their statuses load", () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    const chips = within(screen.getByRole("list", { name: "Suggestions" }));
    expect(chips.getAllByRole("listitem")).toHaveLength(9);
    expect(
      chips.getByRole("button", { name: "Psalm 23 6 verses" }),
    ).toBeInTheDocument();
    expect(chips.queryByText("Memorizing")).not.toBeInTheDocument();
  });

  function verseStatusFor(
    target: { book: string; chapter: number; startVerse: number },
    extra: Partial<MemorizeStatus>,
  ) {
    return ({
      spans: [span],
    }: FunctionArgs<typeof api.verseMemory.memorizeStatus>): MemorizeStatus => {
      return span?.book === target.book &&
        span.chapter === target.chapter &&
        span.startVerse === target.startVerse &&
        span.endVerse === target.startVerse
        ? {
            state: "memorizing",
            destination: {
              kind: "verse",
              verseRefId: `ref-${target.book}` as Id<"verseRefs">,
              span: { ...target, endVerse: target.startVerse },
            },
            allHearted: true,
            ...extra,
          }
        : { state: "none", allHearted: false };
    };
  }

  it("starts a search that is Up next in a pack straight from the row", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatus.mockImplementation(
      verseStatusFor(
        { book: "John", chapter: 3, startVerse: 16 },
        { progress: "upNext", upNextPackName: "Sample · Mix" },
      ),
    );
    renderPage();

    const search = screen.getByRole("combobox", {
      name: "What do you want to memorize?",
    });
    await userEvent.type(search, "John 3:16");

    const row = await screen.findByRole("link", {
      name: "John 3:16 Up next in Sample · Mix Start now",
    });
    const learnHref =
      "/memory/learn?book=John&chapter=3&startVerse=16&endVerse=16&return=%2Fmemory";
    expect(row).toHaveAttribute("href", learnHref);
    expect(screen.queryByText("Memorizing")).not.toBeInTheDocument();

    await userEvent.type(search, "{Enter}");
    expect(mocks.navigate).toHaveBeenCalledWith({ href: learnHref });
    expect(mocks.openSheet).not.toHaveBeenCalled();
  });

  it("offers Start for a verse added but never practiced", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatus.mockImplementation(
      verseStatusFor(
        { book: "Psalms", chapter: 121, startVerse: 1 },
        { progress: "notStarted" },
      ),
    );
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Psalm 121:1",
    );

    expect(
      await screen.findByRole("link", {
        name: "Psalm 121:1 Added · not started yet Start",
      }),
    ).toHaveAttribute(
      "href",
      "/memory/learn?book=Psalms&chapter=121&startVerse=1&endVerse=1&return=%2Fmemory",
    );
    expect(screen.queryByText("Memorizing")).not.toBeInTheDocument();
  });

  it("marks a search already being memorized and opens its drawer", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatus.mockImplementation(({ spans: [span] }) => {
      return span?.book === "John" && span.chapter === 1
        ? {
            state: "memorizing",
            destination: {
              kind: "verse",
              verseRefId: "john11" as Id<"verseRefs">,
              span: { book: "John", chapter: 1, startVerse: 1, endVerse: 1 },
            },
            progress: "learning",
            allHearted: true,
          }
        : { state: "none", allHearted: false };
    });
    renderPage();

    const search = screen.getByRole("combobox", {
      name: "What do you want to memorize?",
    });
    await userEvent.type(search, "John 1:1");

    const row = await screen.findByRole("link", {
      name: "John 1:1 Memorizing Open",
    });
    expect(row).toHaveAttribute("href", "/memory?panel=verse%3Ajohn11");
    expect(
      screen.queryByRole("button", { name: /^Memorize John 1:1/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(row);
    expect(mocks.navigate).toHaveBeenCalledWith({
      href: "/memory?panel=verse%3Ajohn11",
    });

    mocks.navigate.mockReset();
    await userEvent.type(search, "{Enter}");
    expect(mocks.navigate).toHaveBeenCalledWith({
      href: "/memory?panel=verse%3Ajohn11",
    });
    expect(mocks.openSheet).not.toHaveBeenCalled();
  });

  it("says when a search is part of a passage and opens that passage", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatus.mockReturnValue({
      state: "partOf",
      title: "Romans 8",
      destination: { kind: "pack", packId: "p8" as Id<"packs"> },
      allHearted: true,
    });
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Romans 8:28",
    );

    expect(
      await screen.findByRole("link", {
        name: "Romans 8:28 Part of Romans 8 Open",
      }),
    ).toHaveAttribute("href", "/memory?panel=pack%3Ap8");
  });

  it("keeps Memorize for a search that only overlaps a passage", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    memorizeStatus.mockReturnValue({
      state: "overlaps",
      title: "Psalm 23:1–3",
      destination: { kind: "pack", packId: "p23" as Id<"packs"> },
      allHearted: true,
    });
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Psalm 23",
    );
    await new Promise((resolve) => setTimeout(resolve, 300));

    await userEvent.click(
      screen.getByRole("button", { name: /^Memorize Psalm 23/ }),
    );
    expect(mocks.openSheet).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "chapters", startChapter: 23 }),
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("memorizes a range of chapters from the search", async () => {
    todayQuery.mockReturnValue(WORK_TODAY);
    renderPage();

    await userEvent.type(
      screen.getByRole("combobox", { name: "What do you want to memorize?" }),
      "Matthew 5-7",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /^Memorize Sermon on the Mount/ }),
    );
    expect(mocks.openSheet).toHaveBeenCalledWith({
      kind: "chapters",
      book: "Matthew",
      startChapter: 5,
      endChapter: 7,
      presetId: "matthew-5-7",
      title: "Sermon on the Mount",
    });
  });

  describe("reference autocomplete", () => {
    function search() {
      return screen.getByRole("combobox", {
        name: "What do you want to memorize?",
      });
    }

    function suggestions() {
      return within(
        screen.getByRole("listbox", { name: "Reference suggestions" }),
      );
    }

    it("suggests books, then chapters, and accepts with the keyboard", async () => {
      todayQuery.mockReturnValue(WORK_TODAY);
      renderPage();

      const input = search();
      expect(input).toHaveAttribute("aria-expanded", "false");
      await userEvent.type(input, "2 pe");

      expect(input).toHaveAttribute("aria-expanded", "true");
      const peter = suggestions().getByRole("option", {
        name: "2 Peter, 3 chapters",
      });
      expect(peter).toHaveAttribute("aria-selected", "true");
      expect(input).toHaveAttribute("aria-activedescendant", peter.id);
      expect(input).toHaveAttribute(
        "aria-controls",
        screen.getByRole("listbox").id,
      );
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(
        screen.queryByText(/We couldn't find that reference/),
      ).not.toBeInTheDocument();

      await userEvent.keyboard("{Enter}");
      expect(input).toHaveValue("2 Peter ");
      expect(
        suggestions()
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual([
        "2 Peter 1, 21 verses",
        "2 Peter 2, 22 verses",
        "2 Peter 3, 18 verses",
      ]);

      await userEvent.keyboard("{ArrowDown}");
      const second = suggestions().getByRole("option", {
        name: "2 Peter 2, 22 verses",
      });
      expect(second).toHaveAttribute("aria-selected", "true");
      expect(input).toHaveAttribute("aria-activedescendant", second.id);

      await userEvent.keyboard("{Tab}");
      expect(input).toHaveValue("2 Peter 2");
      expect(input).toHaveFocus();
      expect(input).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /^Memorize 2 Peter 2/ }),
      ).toBeInTheDocument();
      expect(mocks.openSheet).not.toHaveBeenCalled();
    });

    it("closes on Escape and reopens with the arrow keys", async () => {
      todayQuery.mockReturnValue(WORK_TODAY);
      renderPage();

      const input = search();
      await userEvent.type(input, "2 pe");
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(input).toHaveAttribute("aria-expanded", "false");
      expect(input).toHaveValue("2 pe");

      await userEvent.keyboard("{ArrowDown}");
      expect(
        suggestions().getByRole("option", { name: "2 Peter, 3 chapters" }),
      ).toHaveAttribute("aria-selected", "true");
    });

    it("accepts a clicked suggestion into the search", async () => {
      todayQuery.mockReturnValue(WORK_TODAY);
      renderPage();

      const input = search();
      await userEvent.type(input, "John 3:16-");
      await userEvent.click(
        suggestions().getByRole("option", { name: "John 3:16–18, 3 verses" }),
      );

      expect(input).toHaveValue("John 3:16–18");
      expect(input).toHaveFocus();
      await userEvent.click(
        screen.getByRole("button", { name: /^Memorize John 3:16–18/ }),
      );
      expect(mocks.openSheet).toHaveBeenCalledWith({
        kind: "spans",
        spans: [{ book: "John", chapter: 3, startVerse: 16, endVerse: 18 }],
      });
    });

    it("previews the text of a matched verse span", async () => {
      todayQuery.mockReturnValue(WORK_TODAY);
      renderPage();

      await userEvent.type(search(), "2 peter 2:9-10");

      expect(
        screen.getByRole("button", { name: /^Memorize 2 Peter 2:9–10/ }),
      ).toBeInTheDocument();
      expect(screen.getByText("2 Peter 2:9–10 verse text.")).toHaveClass(
        "font-serif",
        "line-clamp-3",
      );
    });

    it("shows no preview for a whole chapter", async () => {
      todayQuery.mockReturnValue(WORK_TODAY);
      renderPage();

      await userEvent.type(search(), "Psalm 23");

      expect(
        screen.getByRole("button", { name: /^Memorize Psalm 23/ }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/verse text\./)).not.toBeInTheDocument();
      expect(mocks.esvRefs).toEqual([]);
    });
  });
});
