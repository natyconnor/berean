import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  passageReviewTries,
  toPassageView,
} from "../../convex/lib/passageMemory";
import { refreshPieceIndexes } from "@/components/memory/passage/passage-session-model";
import { passageHeartSpans } from "./hearted-verse-coverage";
import { isStaleVerse } from "./memory-stale";
import { requiredRepsFor } from "./memory-scheduler";
import { isPassageDueForLearning, isPassageDueForReview } from "./passage-due";
import { packAllowsPassageMode } from "./passage-eligibility";
import { PASSAGE_MAX_ADDS_PER_DAY } from "./passage-frontier";
import {
  reducePassageSession,
  type PassageSessionState,
} from "./passage-session";
import { shakyFirstLettersHint } from "./passage-shaky";
import {
  buildPreviewPassagePacks,
  buildPreviewPassageSeed,
  previewPassageMemoryFields,
  testerLearningRefreshPacks,
  testerMaintenancePacks,
  testerRefreshPacks,
  testerSectionRecitalPacks,
  testerStalePacks,
  type PreviewPassageSeedPack,
} from "./preview-passage-seed";
import { scopesEqual } from "./scope-equality";

const NOW = 1_700_000_000_000;
const TZ = 300;
const PASSAGE = "passageMemory:1" as Id<"passageMemory">;
const PROD = "prod:berean-123";

function staleNow(pack: PreviewPassageSeedPack): boolean {
  const passage = pack.passage!;
  const logged = (passage.reviews ?? []).map(
    (review, index): Doc<"passageReviews"> => ({
      _id: `passageReviews:${index}` as Id<"passageReviews">,
      _creationTime: index,
      userId: "users:1" as Id<"users">,
      packId: "packs:1" as Id<"packs">,
      passageMemoryId: PASSAGE,
      kind: "review",
      ...review,
    }),
  );
  const newestFirst = [...logged].sort(
    (a, b) => b._creationTime - a._creationTime,
  );
  return isStaleVerse({
    status: passage.status === "mastered" ? "mastered" : "reviewing",
    dueAt: passage.schedule.dueAt,
    intervalDays: passage.schedule.intervalDays,
    now: NOW,
    lastReviews: passageReviewTries(newestFirst, PASSAGE),
  });
}

function passageView(pack: PreviewPassageSeedPack, id: number) {
  return toPassageView(
    {
      _id: `passageMemory:${id}` as Id<"passageMemory">,
      _creationTime: NOW,
      userId: "users:u" as Id<"users">,
      packId: `packs:${id}` as Id<"packs">,
      ...previewPassageMemoryFields(pack.passage!, NOW),
    },
    NOW,
    TZ,
  );
}

describe("buildPreviewPassageSeed", () => {
  const plan = buildPreviewPassageSeed(NOW, TZ);
  const role = (name: PreviewPassageSeedPack["role"]) =>
    plan.packs.find((pack) => pack.role === name)!;

  it("covers the four manual-test roles", () => {
    expect(new Set(plan.packs.map((pack) => pack.role))).toEqual(
      new Set([
        "readyToStart",
        "buildingDue",
        "budgetExhausted",
        "maintenanceDue",
      ]),
    );
  });

  it("keeps the ready-to-start pack passage-eligible and unstarted", () => {
    const ready = role("readyToStart");
    expect(packAllowsPassageMode(ready.scope)).toBe(true);
    expect(ready.passage).toBeUndefined();
  });

  it("seeds a building pack that is learn-due today, in short pieces", () => {
    const passage = role("buildingDue").passage!;
    expect(
      isPassageDueForLearning(
        {
          status: passage.status,
          dueAt: passage.schedule.dueAt,
          pieces: passage.pieces,
          addsOnDay: passage.addsOnDay,
          addDayKey: passage.addDayKey,
        },
        NOW,
        TZ,
      ),
    ).toBe(true);
    expect(passage.pieces.length).toBeGreaterThan(10);
    for (const piece of passage.pieces) {
      expect(piece.endVerse - piece.startVerse + 1).toBeLessThanOrEqual(4);
    }
  });

  it("seeds a budget-exhausted pack at the daily introduce cap with pieces left", () => {
    const passage = role("budgetExhausted").passage!;
    expect(passage.addsOnDay).toBe(PASSAGE_MAX_ADDS_PER_DAY);
    expect(
      passage.pieces.some((piece) => piece.attachment === "unreached"),
    ).toBe(true);
  });

  it("seeds a maintenance pack that is all solid and review-due now", () => {
    const passage = role("maintenanceDue").passage!;
    expect(passage.pieces.every((piece) => piece.attachment === "solid")).toBe(
      true,
    );
    expect(
      isPassageDueForReview(
        { status: passage.status, dueAt: passage.schedule.dueAt },
        NOW,
      ),
    ).toBe(true);
  });

  it("gives each seeded passage one heart span per chapter, covering its pieces", () => {
    for (const pack of plan.packs.filter((item) => item.passage)) {
      const pieces = pack.passage!.pieces;
      const chapters = new Set(
        pieces.map((piece) => `${piece.book}:${piece.chapter}`),
      );
      const hearts = passageHeartSpans(pieces);
      expect(hearts).toHaveLength(chapters.size);
      expect(hearts[0]?.startVerse).toBe(pieces[0]?.startVerse);
      expect(hearts.at(-1)?.endVerse).toBe(pieces.at(-1)?.endVerse);
    }
  });
});

describe("tester passage fixtures", () => {
  it.each([
    ["testerMaintenancePacks", testerMaintenancePacks],
    ["testerSectionRecitalPacks", testerSectionRecitalPacks],
    ["testerRefreshPacks", testerRefreshPacks],
    ["testerLearningRefreshPacks", testerLearningRefreshPacks],
    ["testerStalePacks", testerStalePacks],
  ])("%s adds nothing on a production deployment", (_name, build) => {
    expect(build(NOW, PROD)).toEqual([]);
  });

  it("seeds only the base sample on production", () => {
    const baseIds = buildPreviewPassageSeed(NOW, TZ).packs.map((p) => p.id);
    expect(buildPreviewPassagePacks(NOW, TZ, PROD).map((p) => p.id)).toEqual(
      baseIds,
    );
  });

  it("gives every fixture off production a distinct id and scope", () => {
    const all = buildPreviewPassagePacks(NOW, TZ, "preview:berean-pr-1");
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        expect(scopesEqual(all[i].scope, all[j].scope)).toBe(false);
      }
    }
  });

  describe("section recital", () => {
    const [pack] = testerSectionRecitalPacks(NOW, undefined);
    const passage = pack.passage!;
    const state: PassageSessionState = {
      phase: "frontier",
      pieces: passage.pieces,
      addsOnDay: passage.addsOnDay,
      now: NOW,
      tzOffsetMinutes: TZ,
    };

    it("leaves its first section one From memory pass from complete", () => {
      const last = passage.pieces
        .filter((piece) => piece.sectionIndex === 0)
        .at(-1)!;
      expect(last).toMatchObject({
        attachment: "attached",
        learnStage: 3,
        stageReps: requiredRepsFor(3) - 1,
        dueAt: NOW,
      });
    });

    it("reaches Section complete on that one pass, and not on a miss", () => {
      const attempt = (accuracy: number) =>
        reducePassageSession(state, { type: "attempt", accuracy, now: NOW })
          .phase;
      expect(attempt(100)).toBe("section-complete");
      expect(attempt(50)).not.toBe("section-complete");
    });
  });

  describe("refresh", () => {
    it("seeds a mastered passage that is neither due nor stale", () => {
      const [pack] = testerRefreshPacks(NOW, undefined);
      const view = passageView(pack, 117);
      expect(view.status).toBe("mastered");
      expect(isPassageDueForReview(view, NOW)).toBe(false);
      expect(staleNow(pack)).toBe(false);
    });

    it("hints only the mastered passage's shaky verse", () => {
      const [pack] = testerRefreshPacks(NOW, undefined);
      const [first, second] = shakyFirstLettersHint(
        [
          { chapter: 117, verse: 1, text: "Praise the Lord, all nations!" },
          { chapter: 117, verse: 2, text: "For great is his steadfast love" },
        ],
        passageView(pack, 117).shakyVerses ?? [],
      );
      expect(first).not.toMatch(/[a-z]/i);
      expect(second).toBe("F__ g____ i_ h__ s________ l___");
    });

    it("seeds a learning passage whose shaky verse is in a refreshable piece", () => {
      const [pack] = testerLearningRefreshPacks(NOW, undefined);
      const view = passageView(pack, 121);
      expect(view.status).toBe("building");
      expect(refreshPieceIndexes(view.status, view.pieces)).toEqual([0, 1]);
      expect(view.shakyVerses).toEqual([
        { chapter: 121, verse: view.pieces[1]?.startVerse },
      ]);
    });
  });

  describe("stale", () => {
    const packs = testerStalePacks(NOW, undefined);

    it("is stale by review misses, not by time", () => {
      expect(
        packs.map((pack) => ({
          status: pack.passage!.status,
          due: isPassageDueForReview(
            {
              status: pack.passage!.status,
              dueAt: pack.passage!.schedule.dueAt,
            },
            NOW,
          ),
          stale: staleNow(pack),
        })),
      ).toEqual([
        { status: "reviewing", due: true, stale: true },
        { status: "reviewing", due: false, stale: true },
        { status: "mastered", due: false, stale: false },
      ]);
      for (const pack of packs) {
        expect(NOW - pack.passage!.schedule.dueAt).toBeLessThan(7 * 86_400_000);
      }
    });

    it("keeps every shaky verse inside the passage", () => {
      for (const pack of packs) {
        const passage = pack.passage!;
        for (const key of passage.shakyVerses ?? []) {
          expect(
            passage.pieces.some(
              (piece) =>
                piece.chapter === key.chapter &&
                piece.startVerse <= key.verse &&
                key.verse <= piece.endVerse,
            ),
          ).toBe(true);
        }
      }
    });
  });
});

describe("buildPreviewPassagePacks", () => {
  it("keeps just the requested packs, in seed order", () => {
    const packs = buildPreviewPassagePacks(
      NOW,
      TZ,
      undefined,
      new Set(["passage-review-psalm-13", "passage-ready-psalm-1"]),
    );
    expect(packs.map((p) => p.id)).toEqual([
      "passage-ready-psalm-1",
      "passage-review-psalm-13",
    ]);
  });

  it("fails, rather than dropping it, when a requested tester pack isn't seeded here", () => {
    expect(() =>
      buildPreviewPassagePacks(
        NOW,
        TZ,
        PROD,
        new Set(["passage-review-psalm-13"]),
      ),
    ).toThrow(/not available on this deployment: passage-review-psalm-13/);
  });
});
