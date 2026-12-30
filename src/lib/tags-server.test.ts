import { describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import { matchesTagFilters, syncUserTagsFromNote } from "../../convex/lib/tags";
import { MAX_TAG_LENGTH, normalizeTag, normalizeTags } from "@/lib/tag-utils";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;

describe("normalizeTag", () => {
  it("trims, lowercases, and collapses inner whitespace", () => {
    expect(normalizeTag("  Grace   and   Truth  ")).toBe("grace and truth");
  });

  it("truncates at MAX_TAG_LENGTH", () => {
    expect(normalizeTag("a".repeat(MAX_TAG_LENGTH + 10))).toHaveLength(
      MAX_TAG_LENGTH,
    );
  });
});

describe("normalizeTags", () => {
  it("drops blanks and duplicates after normalizing", () => {
    expect(
      normalizeTags(["  Faith ", "faith", "", "   ", "Hope  and\tJoy"]),
    ).toEqual(["faith", "hope and joy"]);
  });
});

describe("matchesTagFilters", () => {
  it("matches everything when there are no filters", () => {
    expect(matchesTagFilters([], [], "all")).toBe(true);
  });

  it("matches nothing for an untagged note under a filter", () => {
    expect(matchesTagFilters([], ["grace"], "any")).toBe(false);
  });

  it("needs one filter tag in any mode and every filter tag in all mode", () => {
    const tags = ["  Grace ", "Hope"];
    expect(matchesTagFilters(tags, ["grace", "faith"], "any")).toBe(true);
    expect(matchesTagFilters(tags, ["grace", "faith"], "all")).toBe(false);
    expect(
      matchesTagFilters(["Grace", "Faith", "Hope"], ["grace", "faith"], "all"),
    ).toBe(true);
  });
});

describe("syncUserTagsFromNote", () => {
  async function seed() {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("userTags", {
      userId: USER,
      tag: "grace",
      label: "Grace",
      source: "starter",
      createdAt: 10,
      updatedAt: 10,
    });
    await fake.ctx.db.insert("userTags", {
      userId: OTHER_USER,
      tag: "custom-one",
      label: "Other User Label",
      source: "custom",
      createdAt: 10,
      updatedAt: 10,
    });
    await syncUserTagsFromNote(
      fake.ctx,
      USER,
      ["  GRACE ", "custom-one", "custom-one"],
      500,
    );
    const userRows = fake.rows("userTags").filter((r) => r.userId === USER);
    return { fake, userRows };
  }

  it("keeps an existing starter tag's label and marks it used", async () => {
    const { userRows } = await seed();
    expect(userRows.find((r) => r.tag === "grace")).toMatchObject({
      label: "Grace",
      source: "starter",
      updatedAt: 500,
      lastUsedAt: 500,
    });
  });

  it("adds a new custom tag once, however often the note repeats it", async () => {
    const { userRows } = await seed();
    expect(userRows.filter((r) => r.tag === "custom-one")).toHaveLength(1);
    expect(userRows.find((r) => r.tag === "custom-one")).toMatchObject({
      label: "custom-one",
      source: "custom",
      createdAt: 500,
      lastUsedAt: 500,
    });
  });

  it("leaves another user's same-named tag alone", async () => {
    const { fake } = await seed();
    expect(
      fake.rows("userTags").find((r) => r.userId === OTHER_USER),
    ).toMatchObject({ label: "Other User Label", updatedAt: 10 });
  });
});
