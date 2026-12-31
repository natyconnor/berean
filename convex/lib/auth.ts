import { getAuthUserId } from "@convex-dev/auth/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export async function getCurrentUser(
  ctx: QueryCtx | MutationCtx,
): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new Error("Not authenticated");
  }

  const user = await ctx.db.get(userId);
  if (!user) {
    throw new Error("User not found");
  }

  return user;
}

/**
 * The signed-in user, for mutations. A sign-in token outlives a deleted
 * account, so this also checks that the `users` row still exists: a late write
 * from an open tab would otherwise leave rows behind for a deleted user.
 */
export async function getCurrentUserId(ctx: MutationCtx): Promise<Id<"users">> {
  return (await getCurrentUser(ctx))._id;
}

/**
 * The signed-in user, for queries. Trusts the token without reading `users`,
 * so live queries don't rerun when that row changes, and don't throw between
 * deleting an account and signing out.
 */
export async function getCurrentUserIdOrNull(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users"> | null> {
  return await getAuthUserId(ctx);
}

type AuthenticatedActionIdentity = NonNullable<
  Awaited<ReturnType<ActionCtx["auth"]["getUserIdentity"]>>
>;

export async function requireActionIdentity(
  ctx: ActionCtx,
): Promise<AuthenticatedActionIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not authenticated");
  }
  return identity;
}

/** Convex dashboard variable. Never put its value in code or tests. */
export const ADMIN_EMAIL_ENV = "BEREAN_ADMIN_EMAIL";

/**
 * True only for the signed-in Google user whose email matches the server-only
 * admin variable, compared case-insensitively. Unset, signed out, deleted, or
 * a mismatch is no.
 */
export async function isStatsAdmin(
  ctx: QueryCtx | MutationCtx,
): Promise<boolean> {
  const expected = process.env[ADMIN_EMAIL_ENV]?.trim();
  if (!expected) return false;
  const userId = await getCurrentUserIdOrNull(ctx);
  if (!userId) return false;
  const user = await ctx.db.get(userId);
  if (!user) return false;
  const email = "email" in user ? user.email : undefined;
  if (typeof email !== "string") return false;
  if (email.trim().toLowerCase() !== expected.toLowerCase()) return false;
  const google = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) =>
      q.eq("userId", userId).eq("provider", "google"),
    )
    .first();
  return google !== null;
}
