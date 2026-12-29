import { describe, expect, it } from "vitest";

import { get, resolveMembers, touch } from "../../convex/packs";
import { getForPack } from "../../convex/passageMemory";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const JUNK_PACK_ID = "abcdefgh";

type RegisteredFn<A> = {
  exportArgs: () => string;
  _handler: (ctx: unknown, args: A) => Promise<unknown>;
};

function registered<A>(fn: object): RegisteredFn<A> {
  return fn as RegisteredFn<A>;
}

function packIdFieldType(
  exportArgs: () => string,
  field: "id" | "packId",
): string {
  const args = JSON.parse(exportArgs()) as {
    value: Record<string, { fieldType: { type: string } }>;
  };
  return args.value[field].fieldType.type;
}

describe("pack route ids", () => {
  const getFn = registered<{ id: string }>(get);
  const membersFn = registered<{ id: string; now: number }>(resolveMembers);
  const touchFn = registered<{ id: string }>(touch);
  const passageFn = registered<{
    packId: string;
    now: number;
    tzOffsetMinutes: number;
  }>(getForPack);

  it("accepts a well-formed junk pack id as a string, not a Convex id", () => {
    expect(packIdFieldType(getFn.exportArgs, "id")).toBe("string");
    expect(packIdFieldType(membersFn.exportArgs, "id")).toBe("string");
    expect(packIdFieldType(touchFn.exportArgs, "id")).toBe("string");
    expect(packIdFieldType(passageFn.exportArgs, "packId")).toBe("string");
  });

  it("returns not-found for a well-formed junk pack id without throwing", async () => {
    const fake = createFakeConvexCtx();
    fake.signIn("users:u1");
    const { ctx } = fake;
    await expect(getFn._handler(ctx, { id: JUNK_PACK_ID })).resolves.toBeNull();
    await expect(
      membersFn._handler(ctx, { id: JUNK_PACK_ID, now: 0 }),
    ).resolves.toEqual([]);
    await expect(
      passageFn._handler(ctx, {
        packId: JUNK_PACK_ID,
        now: 0,
        tzOffsetMinutes: 0,
      }),
    ).resolves.toBeNull();
    await expect(
      touchFn._handler(ctx, { id: JUNK_PACK_ID }),
    ).resolves.toBeNull();
    // It never looked the junk id up.
    expect(fake.reads).not.toContain(`get:${JUNK_PACK_ID}`);
  });
});
