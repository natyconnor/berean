import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { createPlainTextNoteBody } from "../../convex/lib/noteContent";
import { create, remove } from "../../convex/notes";
import {
  upsert,
  remove as removeDraft,
  listForChapter,
} from "../../convex/noteDrafts";
import { getOnboardingStatus } from "../../convex/onboarding";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER_ID = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;

function handlerOf(fn: unknown): Handler {
  return (fn as { _handler: Handler })._handler;
}

function asId(value: unknown): string {
  if (typeof value !== "string") throw new Error("expected id");
  return value;
}

const upsertDraft = handlerOf(upsert);
const removeDraftHandler = handlerOf(removeDraft);
const listDrafts = handlerOf(listForChapter);
const createNote = handlerOf(create);
const removeNote = handlerOf(remove);
const onboardingStatus = handlerOf(getOnboardingStatus);

function signedInCtx() {
  const fake = createFakeConvexCtx();
  fake.signIn(USER_ID);
  return fake;
}

const john = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

describe("note draft storage", () => {
  it("autosaves a new draft and reloads it for the chapter", async () => {
    const fake = signedInCtx();
    const id = await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("unfinished"),
      tags: ["grace"],
      verseRef: john,
    });
    expect(id).toBeTruthy();
    const listed = (await listDrafts(fake.ctx, {
      book: "John",
      chapter: 1,
    })) as { content: string; tags: string[] }[];
    expect(listed).toHaveLength(1);
    expect(listed[0].content).toBe("unfinished");
    expect(listed[0].tags).toEqual(["grace"]);
  });

  it("upserts by clientKey instead of inserting a second row", async () => {
    const fake = signedInCtx();
    const first = await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("one"),
      tags: [],
      verseRef: john,
    });
    const second = await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("two"),
      tags: [],
      verseRef: john,
    });
    expect(second).toBe(first);
    expect(fake.rows("noteDrafts")).toHaveLength(1);
    expect(fake.rows("noteDrafts")[0].content).toBe("two");
  });

  it("does not keep an empty or tags-only new draft", async () => {
    const fake = signedInCtx();
    const empty = await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("   "),
      tags: ["grace"],
      verseRef: john,
    });
    expect(empty).toBeNull();
    expect(fake.rows("noteDrafts")).toHaveLength(0);

    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("typed"),
      tags: ["grace"],
      verseRef: john,
    });
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody(""),
      tags: ["grace"],
      verseRef: john,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(0);
  });

  it("stores an edit draft on a saved note and a separate new draft", async () => {
    const fake = signedInCtx();
    const noteId = asId(
      await createNote(fake.ctx, {
        body: createPlainTextNoteBody("saved"),
        tags: [],
      }),
    );
    await upsertDraft(fake.ctx, {
      clientKey: `edit/${noteId}`,
      noteId,
      body: createPlainTextNoteBody("editing"),
      tags: [],
      verseRef: john,
    });
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("brand new"),
      tags: [],
      verseRef: john,
    });
    const listed = (await listDrafts(fake.ctx, {
      book: "John",
      chapter: 1,
    })) as { noteId?: string; content: string }[];
    expect(listed).toHaveLength(2);
    expect(listed.some((row) => row.noteId === noteId)).toBe(true);
    expect(listed.some((row) => row.content === "brand new")).toBe(true);
  });

  it("stores a range and a chapter-level draft", async () => {
    const fake = signedInCtx();
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:3",
      body: createPlainTextNoteBody("range"),
      tags: [],
      verseRef: { ...john, endVerse: 3 },
    });
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/chapter",
      body: createPlainTextNoteBody("chapter note"),
      tags: [],
      verseRef: { ...john, scope: "chapter" as const },
    });
    const listed = (await listDrafts(fake.ctx, {
      book: "John",
      chapter: 1,
    })) as {
      startVerse: number;
      endVerse: number;
      scope?: string;
      content: string;
    }[];
    expect(listed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          startVerse: 1,
          endVerse: 3,
          content: "range",
        }),
        expect.objectContaining({
          scope: "chapter",
          content: "chapter note",
        }),
      ]),
    );
  });

  it("keeps drafts out of saved notes and onboarding", async () => {
    const fake = signedInCtx();
    await fake.ctx.db.insert("userOnboardingMilestones", {
      userId: USER_ID,
      notesCount: 0,
      taggedNotesCount: 0,
      tagCounts: [],
      updatedAt: 1,
      builtAt: 1,
    });
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("secret draft phrase"),
      tags: ["draft-only"],
      verseRef: john,
    });
    expect(fake.rows("notes")).toHaveLength(0);
    const status = (await onboardingStatus(fake.ctx, {})) as {
      milestones: { notesCount: number; distinctTagCount: number };
    };
    expect(status.milestones.notesCount).toBe(0);
    expect(status.milestones.distinctTagCount).toBe(0);
  });

  it("deletes an edit draft when the saved note is deleted", async () => {
    const fake = signedInCtx();
    const noteId = asId(
      await createNote(fake.ctx, {
        body: createPlainTextNoteBody("saved"),
        tags: [],
      }),
    );
    await upsertDraft(fake.ctx, {
      clientKey: `edit/${noteId}`,
      noteId,
      body: createPlainTextNoteBody("editing"),
      tags: [],
      verseRef: john,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(1);
    await removeNote(fake.ctx, { id: noteId });
    expect(fake.rows("noteDrafts")).toHaveLength(0);
    expect(fake.rows("notes")).toHaveLength(0);
  });

  it("remove deletes a draft by client key", async () => {
    const fake = signedInCtx();
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("gone soon"),
      tags: [],
      verseRef: john,
    });
    await removeDraftHandler(fake.ctx, { clientKey: "new/John/1/new:1:1" });
    expect(fake.rows("noteDrafts")).toHaveLength(0);
  });

  it("does not recreate a draft when an in-flight upsert lands after remove", async () => {
    const fake = signedInCtx();
    const clientKey = "new/John/1/new:1:1";
    await upsertDraft(fake.ctx, {
      clientKey,
      body: createPlainTextNoteBody("before delete"),
      tags: [],
      verseRef: john,
    });
    await removeDraftHandler(fake.ctx, { clientKey });
    expect(fake.rows("noteDrafts")).toHaveLength(0);

    await upsertDraft(fake.ctx, {
      clientKey,
      body: createPlainTextNoteBody("late ack"),
      tags: [],
      verseRef: john,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(0);
  });

  it("does not insert a draft that was deleted before the first upsert arrived", async () => {
    const fake = signedInCtx();
    const clientKey = "new/John/1/new:1:2";
    await removeDraftHandler(fake.ctx, { clientKey });
    await upsertDraft(fake.ctx, {
      clientKey,
      body: createPlainTextNoteBody("too late"),
      tags: [],
      verseRef: john,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(0);
  });

  it("accepts a new upsert after delete when the client write is newer than the deletion", async () => {
    const fake = signedInCtx();
    const clientKey = "edit/note_1";
    await upsertDraft(fake.ctx, {
      clientKey,
      body: createPlainTextNoteBody("old edit"),
      tags: [],
      verseRef: john,
    });
    await removeDraftHandler(fake.ctx, { clientKey });
    await upsertDraft(fake.ctx, {
      clientKey,
      body: createPlainTextNoteBody("new session"),
      tags: [],
      verseRef: john,
      clientUpdatedAt: Date.now() + 1000,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(1);
    expect(fake.rows("noteDrafts")[0].content).toBe("new session");
  });

  it("compares clientUpdatedAt to server deletedAt so a skewed device clock cannot resurrect or drop a draft", async () => {
    const SERVER_NOW = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW);
    try {
      const fake = signedInCtx();
      const clientKey = "new/John/1/new:1:3";
      await upsertDraft(fake.ctx, {
        clientKey,
        body: createPlainTextNoteBody("before delete"),
        tags: [],
        verseRef: john,
      });
      await removeDraftHandler(fake.ctx, { clientKey });
      expect(fake.rows("noteDrafts")).toHaveLength(0);

      await upsertDraft(fake.ctx, {
        clientKey,
        body: createPlainTextNoteBody("device clock ahead"),
        tags: [],
        verseRef: john,
        clientUpdatedAt: SERVER_NOW,
      });
      expect(fake.rows("noteDrafts")).toHaveLength(0);

      await upsertDraft(fake.ctx, {
        clientKey,
        body: createPlainTextNoteBody("typed after delete"),
        tags: [],
        verseRef: john,
        clientUpdatedAt: SERVER_NOW + 1,
      });
      expect(fake.rows("noteDrafts")).toHaveLength(1);
      expect(fake.rows("noteDrafts")[0].content).toBe("typed after delete");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("keeps the last upsert that reaches the server, whatever the client clock", async () => {
    const fake = signedInCtx();
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("A_SKEW"),
      tags: [],
      verseRef: john,
    });
    const firstUpdatedAt = fake.rows("noteDrafts")[0].updatedAt as number;
    await upsertDraft(fake.ctx, {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("B_LATER"),
      tags: [],
      verseRef: john,
    });
    expect(fake.rows("noteDrafts")).toHaveLength(1);
    expect(fake.rows("noteDrafts")[0].content).toBe("B_LATER");
    expect(fake.rows("noteDrafts")[0].updatedAt).toBeGreaterThanOrEqual(
      firstUpdatedAt,
    );
  });

  it("rejects an upsert that points at another user's note", async () => {
    const fake = signedInCtx();
    const otherNoteId = await fake.ctx.db.insert("notes", {
      userId: OTHER_USER,
      content: "theirs",
      body: createPlainTextNoteBody("theirs"),
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    });
    await expect(
      upsertDraft(fake.ctx, {
        clientKey: `edit/${otherNoteId}`,
        noteId: otherNoteId,
        body: createPlainTextNoteBody("steal"),
        tags: [],
        verseRef: john,
      }),
    ).rejects.toThrow("Note not found or access denied");
    expect(fake.rows("noteDrafts")).toHaveLength(0);
  });

  it("does not list or delete another user's draft", async () => {
    const fake = signedInCtx();
    await fake.ctx.db.insert("noteDrafts", {
      userId: OTHER_USER,
      clientKey: "new/John/1/new:1:1",
      content: "secret",
      body: createPlainTextNoteBody("secret"),
      tags: [],
      book: "John",
      chapter: 1,
      startVerse: 1,
      endVerse: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    expect(await listDrafts(fake.ctx, { book: "John", chapter: 1 })).toEqual(
      [],
    );
    await removeDraftHandler(fake.ctx, { clientKey: "new/John/1/new:1:1" });
    expect(fake.rows("noteDrafts")).toHaveLength(1);
    expect(fake.rows("noteDrafts")[0].userId).toBe(OTHER_USER);
  });
});
