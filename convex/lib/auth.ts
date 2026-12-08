import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { normalizeRole, type Role } from "./domain";
import { fail } from "./errors";

/**
 * Centralised authentication and authorisation for every public Convex
 * function. Identity always comes from the Clerk JWT that Convex verifies
 * (`ctx.auth.getUserIdentity()`); functions never accept a userId or role
 * from the client.
 */

type Ctx = QueryCtx | MutationCtx;
export type User = Doc<"users">;

// ---- Pure rules (unit-tested without a database) --------------------------

const ROLE_RANK: Record<Role, number> = { user: 0, admin: 1 };

/** An admin satisfies any user requirement; never the other way round. */
export function hasRole(user: { role: string }, required: Role): boolean {
  return ROLE_RANK[normalizeRole(user.role)] >= ROLE_RANK[required];
}

export function isOwner(user: Pick<User, "_id">, resource: { ownerId: User["_id"] }): boolean {
  return resource.ownerId === user._id;
}

export function canManage(user: { _id: User["_id"]; role: string }, resource: { ownerId: User["_id"] }): boolean {
  return isOwner(user, resource) || hasRole(user, "admin");
}

// ---- Context helpers -------------------------------------------------------

/** Returns the signed-in user or null (for queries that also serve visitors). */
export async function getOptionalUser(ctx: Ctx): Promise<User | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<User> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("UNAUTHENTICATED");
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
  if (!user) fail("USER_NOT_FOUND", "Your account is still syncing. Reload the page.");
  return user;
}

export async function requireRole(ctx: Ctx, role: Role): Promise<User> {
  const user = await requireUser(ctx);
  if (!hasRole(user, role)) fail("FORBIDDEN");
  return user;
}

export function assertOwnerOrAdmin(user: User, resource: { ownerId: User["_id"] }): void {
  if (!canManage(user, resource)) fail("FORBIDDEN");
}

export function assertOwner(user: User, resource: { ownerId: User["_id"] }): void {
  if (!isOwner(user, resource)) fail("FORBIDDEN");
}
