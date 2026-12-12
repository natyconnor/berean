import { afterEach, describe, expect, it } from "vitest";

import {
  getDueBadgeSessionDelta,
  noteDueBadgeItem,
  noteLeftoverHeldDueBadge,
  notePassageDismissedDueBadge,
  notePassageDueBadgeAfterSave,
  notePracticeBoardDueBadge,
  noteUnifiedReviewDueBadgeItem,
  noteVerseDueBadgeAfterSave,
  passageCountsInDueBadge,
  resetDueBadgeSession,
  verseCountsInDueBadge,
  verseCountsInDueBadgeAfterSave,
} from "./due-badge-session";
import {
  DAY_MS,
  EASE_START,
  MAX_LEARN_STAGE,
  MIN_LEARNING_LOCK_MS,
  type MemorySchedule,
} from "./memory-scheduler";
import { PASSAGE_MAX_ADDS_PER_DAY } from "./passage-frontier";
import type { PassageDueRow } from "./passage-due";
import type { PassagePiece } from "./passage-pieces";

const NOW = 1_700_000_000_000;
const TZ = 0;

function learning(overrides: Partial<MemorySchedule> = {}): MemorySchedule {
  return {
    status: "learning",
    learnStage: 1,
    stageReps: 0,
    ease: EASE_START,
    intervalDays: 0,
    dueAt: NOW,
    consecutiveCorrect: 0,
    lapses: 0,
    earlyReviewApplied: false,
    ...overrides,
  };
}

function upNext(overrides: Partial<MemorySchedule> = {}): MemorySchedule {
  return learning({ status: "new", learnStage: 0, ...overrides });
}

function reviewing(overrides: Partial<MemorySchedule> = {}): MemorySchedule {
  return {
    status: "reviewing",
    learnStage: MAX_LEARN_STAGE,
    stageReps: 0,
    ease: EASE_START,
    intervalDays: 5,
    dueAt: NOW,
    consecutiveCorrect: 3,
    lapses: 0,
    earlyReviewApplied: false,
    ...overrides,
  };
}

function piece(
  index: number,
  attachment: PassagePiece["attachment"],
  extra?: Partial<PassagePiece>,
): PassagePiece {
  return {
    index,
    book: "John",
    chapter: 3,
    startVerse: index + 1,
    endVerse: index + 1,
    sectionIndex: 0,
    attachment,
    learnStage: 0,
    stageReps: 0,
    ...extra,
  };
}

function building(overrides: Partial<PassageDueRow> = {}): PassageDueRow {
  return {
    status: "building",
    dueAt: NOW,
    addsOnDay: 0,
    pieces: [piece(0, "unreached")],
    ...overrides,
  };
}

afterEach(() => {
  resetDueBadgeSession();
});

describe("verseCountsInDueBadge", () => {
  it("F1: in-progress learning still counts", () => {
    expect(verseCountsInDueBadge(learning(), NOW)).toBe(true);
    expect(
      verseCountsInDueBadgeAfterSave(learning({ stageReps: 1 }), NOW),
    ).toBe(true);
  });

  it("F2: a session lock or graduation no longer counts", () => {
    expect(
      verseCountsInDueBadgeAfterSave(
        learning({ dueAt: NOW + MIN_LEARNING_LOCK_MS }),
        NOW,
      ),
    ).toBe(false);
    expect(
      verseCountsInDueBadgeAfterSave(
        reviewing({ dueAt: NOW + DAY_MS, intervalDays: 1 }),
        NOW,
      ),
    ).toBe(false);
  });

  it("F3: a due review that moves past today no longer counts", () => {
    expect(verseCountsInDueBadge(reviewing(), NOW)).toBe(true);
    expect(
      verseCountsInDueBadgeAfterSave(
        reviewing({ dueAt: NOW + DAY_MS, intervalDays: 1 }),
        NOW,
      ),
    ).toBe(false);
  });

  it("F4: a lapse to learning still counts when lastReviewedAt is stamped", () => {
    const lapsed = learning({ dueAt: NOW + 2 * 60 * 60 * 1000 });
    expect(verseCountsInDueBadge(lapsed, NOW)).toBe(false);
    expect(verseCountsInDueBadgeAfterSave(lapsed, NOW)).toBe(true);
  });

  it("F6: new and not-due schedules do not count", () => {
    expect(verseCountsInDueBadge({ ...learning(), status: "new" }, NOW)).toBe(
      false,
    );
    expect(verseCountsInDueBadge(reviewing({ dueAt: NOW + DAY_MS }), NOW)).toBe(
      false,
    );
  });
});

describe("noteDueBadgeItem", () => {
  it("releases once when countedBefore is true and countsAfter is false", () => {
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: true,
      countsAfter: false,
    });
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: true,
      countsAfter: false,
    });
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("F9: the primitive still records +1 for a member verse", () => {
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: false,
      countsAfter: true,
    });
    expect(getDueBadgeSessionDelta()).toBe(1);
  });

  it("ignores true→true and false→false", () => {
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: true,
      countsAfter: true,
    });
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: false,
      countsAfter: false,
    });
    expect(getDueBadgeSessionDelta()).toBe(0);
  });

  it("F6/F7: a later no-op does not undo a release", () => {
    noteDueBadgeItem({
      key: "passage:p1",
      countedBefore: true,
      countsAfter: false,
    });
    noteDueBadgeItem({
      key: "passage:p1",
      countedBefore: true,
      countsAfter: true,
    });
    noteDueBadgeItem({
      key: "passage:p1",
      countedBefore: false,
      countsAfter: false,
    });
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("resetDueBadgeSession clears the set", () => {
    noteDueBadgeItem({
      key: "verse:v1",
      countedBefore: true,
      countsAfter: false,
    });
    resetDueBadgeSession();
    expect(getDueBadgeSessionDelta()).toBe(0);
  });
});

describe("noteVerseDueBadgeAfterSave", () => {
  it("F2: notes a learning verse that locks", () => {
    noteVerseDueBadgeAfterSave(
      "v1",
      learning(),
      learning({ dueAt: NOW + MIN_LEARNING_LOCK_MS }),
      NOW,
    );
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("F1: does not note an in-progress learning rep", () => {
    noteVerseDueBadgeAfterSave(
      "v1",
      learning(),
      learning({ stageReps: 1 }),
      NOW,
    );
    expect(getDueBadgeSessionDelta()).toBe(0);
  });

  it("F1: a new Up-next verse's first Read save does not raise the badge", () => {
    noteVerseDueBadgeAfterSave("john-3-16", upNext(), learning(), NOW);
    expect(getDueBadgeSessionDelta()).toBe(0);
  });

  it("F1 then F2: finishing today's learning after Read is −1 once", () => {
    noteVerseDueBadgeAfterSave("john-3-16", upNext(), learning(), NOW);
    noteVerseDueBadgeAfterSave(
      "john-3-16",
      learning(),
      learning({ dueAt: NOW + MIN_LEARNING_LOCK_MS }),
      NOW,
    );
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });
});

describe("passageCountsInDueBadge", () => {
  it("F7: a building passage with work today still counts", () => {
    expect(passageCountsInDueBadge(building(), NOW, TZ)).toBe(true);
  });

  it("F7: locked pieces and spent introduces no longer count", () => {
    expect(
      passageCountsInDueBadge(
        building({
          addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
          addDayKey: Math.floor(NOW / DAY_MS),
          pieces: [
            piece(0, "attached", { dueAt: NOW + DAY_MS, learnStage: 2 }),
            piece(1, "unreached"),
          ],
        }),
        NOW,
        TZ,
      ),
    ).toBe(false);
  });

  it("F7: a Memorized passage due tomorrow no longer counts", () => {
    expect(
      passageCountsInDueBadge(
        {
          status: "reviewing",
          dueAt: NOW + DAY_MS,
          addsOnDay: 0,
          pieces: [piece(0, "solid")],
        },
        NOW,
        TZ,
      ),
    ).toBe(false);
  });
});

describe("notePassageDueBadgeAfterSave / dismiss", () => {
  it("F7: notes when a passage has nothing left today", () => {
    notePassageDueBadgeAfterSave(
      "p1",
      building(),
      building({
        addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
        addDayKey: Math.floor(NOW / DAY_MS),
        pieces: [
          piece(0, "attached", { dueAt: NOW + DAY_MS, learnStage: 2 }),
          piece(1, "unreached"),
        ],
      }),
      NOW,
      TZ,
    );
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("F8: notes a counted dismiss and ignores one that did not count", () => {
    notePassageDismissedDueBadge("p1", true);
    notePassageDismissedDueBadge("p2", false);
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("F7: 3 John budget-used fill-in −1, later rope keeps it", () => {
    const before = building({
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: Math.floor(NOW / DAY_MS),
      pieces: [
        piece(0, "solid", { learnStage: 3 }),
        piece(1, "attached", { learnStage: 2 }),
        piece(2, "learning", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(3, "unreached"),
      ],
    });
    const after = building({
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: Math.floor(NOW / DAY_MS),
      pieces: [
        piece(0, "solid", { learnStage: 3 }),
        piece(1, "attached", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(2, "learning", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(3, "unreached"),
      ],
    });
    notePassageDueBadgeAfterSave("3john", before, after, NOW, TZ);
    expect(getDueBadgeSessionDelta()).toBe(-1);
    notePassageDueBadgeAfterSave("3john", after, after, NOW, TZ);
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });
});

function dueLearningMember(verseRefId: string) {
  return {
    verseRefId,
    schedule: { ...learning({ dueAt: NOW }), lastReviewedAt: NOW },
  };
}

describe("noteUnifiedReviewDueBadgeItem", () => {
  it("F9 success: −1 when the pack is no longer review-due", () => {
    noteUnifiedReviewDueBadgeItem(
      "pack1",
      reviewing(),
      reviewing({ dueAt: NOW + DAY_MS, intervalDays: 1 }),
      NOW,
      [
        {
          verseRefId: "v1",
          schedule: {
            ...reviewing({ dueAt: NOW + DAY_MS, intervalDays: 1 }),
            lastReviewedAt: NOW,
          },
        },
        {
          verseRefId: "v2",
          schedule: {
            ...reviewing({ dueAt: NOW + DAY_MS, intervalDays: 1 }),
            lastReviewedAt: NOW,
          },
        },
      ],
    );
    expect(getDueBadgeSessionDelta()).toBe(-1);
  });

  it("F9 miss: −1 for the pack and +1 for each due learning member", () => {
    const members = [
      dueLearningMember("v1"),
      dueLearningMember("v2"),
      dueLearningMember("v3"),
    ];
    noteUnifiedReviewDueBadgeItem(
      "pack1",
      reviewing(),
      learning(),
      NOW,
      members,
    );
    expect(getDueBadgeSessionDelta()).toBe(2);
  });

  it("F9 miss: repeating the same save does not double count", () => {
    const members = [dueLearningMember("v1"), dueLearningMember("v2")];
    noteUnifiedReviewDueBadgeItem(
      "pack1",
      reviewing(),
      learning(),
      NOW,
      members,
    );
    noteUnifiedReviewDueBadgeItem(
      "pack1",
      reviewing(),
      learning(),
      NOW,
      members,
    );
    expect(getDueBadgeSessionDelta()).toBe(1);
  });

  it("F12 reset clears unified miss increments", () => {
    noteUnifiedReviewDueBadgeItem("pack1", reviewing(), learning(), NOW, [
      dueLearningMember("v1"),
      dueLearningMember("v2"),
    ]);
    expect(getDueBadgeSessionDelta()).toBe(1);
    resetDueBadgeSession();
    expect(getDueBadgeSessionDelta()).toBe(0);
  });

  it("does not note a pack that stays review-due", () => {
    noteUnifiedReviewDueBadgeItem("pack1", reviewing(), reviewing(), NOW, [
      {
        verseRefId: "v1",
        schedule: { ...reviewing(), lastReviewedAt: NOW },
      },
    ]);
    expect(getDueBadgeSessionDelta()).toBe(0);
  });
});

describe("notePracticeBoardDueBadge", () => {
  it("uses the unified key for a pack recitation", () => {
    notePracticeBoardDueBadge({
      unifiedPackId: "pack1",
      verseRefId: "v1",
      before: reviewing(),
      after: reviewing({ dueAt: NOW + DAY_MS }),
      now: NOW,
    });
    expect(getDueBadgeSessionDelta()).toBe(-1);
    notePracticeBoardDueBadge({
      verseRefId: "v1",
      before: reviewing(),
      after: reviewing({ dueAt: NOW + DAY_MS }),
      now: NOW,
    });
    expect(getDueBadgeSessionDelta()).toBe(-2);
  });

  it("does not raise the badge when a new verse starts learning", () => {
    notePracticeBoardDueBadge({
      verseRefId: "john-3-16",
      before: upNext(),
      after: learning(),
      now: NOW,
    });
    expect(getDueBadgeSessionDelta()).toBe(0);
  });
});

describe("John 3:16 plus 3 John in one session", () => {
  it("ends at the real count after Up-next Read, lock, passage lock, and rope", () => {
    const passageBefore = building({
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: Math.floor(NOW / DAY_MS),
      pieces: [
        piece(0, "attached", { learnStage: 2 }),
        piece(1, "learning", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(2, "unreached"),
      ],
    });
    const passageAfter = building({
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: Math.floor(NOW / DAY_MS),
      pieces: [
        piece(0, "attached", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(1, "learning", { learnStage: 2, dueAt: NOW + DAY_MS }),
        piece(2, "unreached"),
      ],
    });
    noteVerseDueBadgeAfterSave("john-3-16", upNext(), learning(), NOW);
    noteVerseDueBadgeAfterSave(
      "john-3-16",
      learning(),
      learning({ dueAt: NOW + MIN_LEARNING_LOCK_MS }),
      NOW,
    );
    notePassageDueBadgeAfterSave("3john", passageBefore, passageAfter, NOW, TZ);
    notePassageDueBadgeAfterSave("3john", passageAfter, passageAfter, NOW, TZ);
    expect(getDueBadgeSessionDelta()).toBe(-2);
  });
});

describe("noteLeftoverHeldDueBadge", () => {
  it("F5: notes applied leftovers that are no longer due", () => {
    noteLeftoverHeldDueBadge(
      {
        verses: [
          {
            verseRefId: "v1",
            schedule: reviewing({ dueAt: NOW + DAY_MS }),
          },
        ],
        passages: [
          {
            packId: "p1",
            status: "reviewing",
            dueAt: NOW + DAY_MS,
            addsOnDay: 0,
            pieces: [piece(0, "solid")],
          },
        ],
      },
      NOW,
      TZ,
    );
    expect(getDueBadgeSessionDelta()).toBe(-2);
  });

  it("does not note a leftover lapse that still counts as learning", () => {
    noteLeftoverHeldDueBadge(
      {
        verses: [
          {
            verseRefId: "v1",
            schedule: learning({ dueAt: NOW + 60_000 }),
          },
        ],
        passages: [],
      },
      NOW,
      TZ,
    );
    expect(getDueBadgeSessionDelta()).toBe(0);
  });
});
