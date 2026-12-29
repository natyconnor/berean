import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FunctionReturnType } from "convex/server";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock, pageOf } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { AddToPack } from "./add-to-pack";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
}));

const listMine = convexMock.query(api.packs.listMine);
const addVerse = convexMock.mutation(api.packs.addVerse);
const createAndMemorize = convexMock.mutation(api.packs.createAndMemorize);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const NOW = Date.UTC(2026, 9, 12, 18);
const ROMANS_8_28 = {
  book: "Romans",
  chapter: 8,
  startVerse: 28,
  endVerse: 28,
};

function chapterScope(book: string, chapter: number) {
  return {
    books: [book],
    chapterRanges: [{ book, startChapter: chapter, endChapter: chapter }],
    tags: [],
    tagMatchMode: "any" as const,
  };
}

type ListedPack = FunctionReturnType<typeof api.packs.listMine>["page"][number];

function listedPack(
  id: string,
  name: string,
  extra: Partial<ListedPack> = {},
): ListedPack {
  return {
    _id: id as Id<"packs">,
    name,
    kind: "custom",
    scope: undefined,
    passageRange: undefined,
    lastOpenedAt: 1,
    summary: {
      kind: "pack",
      verseCount: 2,
      learned: 0,
      mastered: 0,
      today: 0,
    },
    ...extra,
  };
}

const passageSummary: ListedPack["summary"] = {
  kind: "passage",
  status: "building",
  verseCount: 39,
  learnedVerses: 4,
  hasWorkToday: true,
  nextDueAt: NOW,
  masteryFraction: 0,
};
const MERCED = listedPack("merced", "Merced Team");

function renderPicker(props: Partial<ComponentProps<typeof AddToPack>> = {}) {
  renderWithProviders(
    <AddToPack reference={ROMANS_8_28} now={NOW} {...props} />,
  );
}

async function openPopover(
  props: Partial<ComponentProps<typeof AddToPack>> = {
    returnTo: "/memory?panel=verse%3Av1",
  },
) {
  renderPicker(props);
  await userEvent.click(screen.getByRole("button", { name: "Add to pack" }));
}

beforeEach(() => {
  addVerse.mockResolvedValue(null);
  createAndMemorize.mockResolvedValue({ packId: "hope" as Id<"packs"> });
  listMine.mockReturnValue(pageOf([]));
});

describe("AddToPack", () => {
  it("doesn't say there are no packs while more are unread", async () => {
    listMine.mockReturnValue(pageOf([], false));
    await openPopover();
    expect(
      screen.getByRole("button", { name: "Load more packs" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No packs yet.")).not.toBeInTheDocument();
  });

  it("lists every pack it can join, and passages that already hold it as disabled", async () => {
    listMine.mockReturnValue(
      pageOf([
        MERCED,
        listedPack("rom8", "Romans 8", {
          kind: "scope",
          scope: chapterScope("Romans", 8),
          summary: passageSummary,
        }),
        listedPack("ps23", "Psalm 23", {
          kind: "scope",
          scope: chapterScope("Psalms", 23),
          summary: passageSummary,
        }),
        listedPack("rom8-pack", "Romans 8 unstarted", {
          kind: "scope",
          scope: chapterScope("Romans", 8),
        }),
      ]),
    );
    await openPopover();

    const newPack = await screen.findByRole("link", { name: "New pack…" });
    expect(newPack).toHaveAttribute(
      "href",
      "/memory/new?book=Romans&chapter=8&startVerse=28&endVerse=28&return=%2Fmemory%3Fpanel%3Dverse%253Av1",
    );
    expect(
      screen.getByRole("button", {
        name: /Romans 8\s*Already part of this passage/,
      }),
    ).toBeDisabled();
    expect(screen.queryByText("Psalm 23")).not.toBeInTheDocument();
    expect(screen.queryByText("Romans 8 unstarted")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Merced Team" }));
    expect(addVerse).toHaveBeenCalledWith({
      id: "merced",
      ...ROMANS_8_28,
    });
    expect(
      await screen.findByRole("button", { name: /Merced Team\s*Added/ }),
    ).toBeDisabled();
  });

  it("says so when there are no packs, still offering New pack…", async () => {
    await openPopover();

    expect(await screen.findByText("No packs yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New pack…" })).toBeInTheDocument();
  });

  it("names a new pack right in the picker without a return path", async () => {
    await openPopover({});

    expect(
      screen.queryByRole("link", { name: "New pack…" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New pack…" }));
    const create = screen.getByRole("button", { name: "Create" });
    expect(create).toBeDisabled();

    const name = screen.getByRole("textbox", { name: "New pack name" });
    expect(name).toHaveFocus();
    await userEvent.type(name, "  Verses on hope {Enter}");

    expect(createAndMemorize).toHaveBeenCalledWith({
      name: "Verses on hope",
      spans: [ROMANS_8_28],
      now: expect.any(Number) as number,
    });
    expect(
      await screen.findByRole("button", { name: "New pack…" }),
    ).toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("keeps the name and says so when making the pack fails", async () => {
    createAndMemorize.mockRejectedValue(new Error("offline"));
    await openPopover({});

    await userEvent.click(screen.getByRole("button", { name: "New pack…" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "New pack name" }),
      "Hope",
    );
    await userEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't make that pack. Please try again.",
    );
    expect(screen.getByRole("textbox", { name: "New pack name" })).toHaveValue(
      "Hope",
    );
  });

  it("is an icon button named for the verse, and remembers what it added", async () => {
    listMine.mockReturnValue(pageOf([MERCED]));
    renderPicker({ variant: "icon" });

    const trigger = screen.getByRole("button", {
      name: "Add Romans 8:28 to a pack",
    });
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("button", { name: "Merced Team" }),
    );
    await screen.findByRole("button", { name: /Merced Team\s*Added/ });

    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Merced Team/ }),
      ).not.toBeInTheDocument(),
    );
    await userEvent.click(trigger);
    expect(
      await screen.findByRole("button", { name: /Merced Team\s*Added/ }),
    ).toBeDisabled();
    expect(addVerse).toHaveBeenCalledTimes(1);
  });
});
