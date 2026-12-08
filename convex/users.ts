import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { getOptionalUser } from "./lib/auth";
import { fail } from "./lib/errors";
import { normalizeRole } from "./lib/domain";
import { roleValidator } from "./schema";

function firstName(full: string | undefined | null): string {
  const name = (full ?? "").trim().split(/\s+/)[0] ?? "";
  return name.slice(0, 40) || "Neighbour";
}

/**
 * Called by the client right after sign-in so the user row exists even if
 * the Clerk webhook has not arrived yet. Creates `user` accounts only and never
 * reads or writes `role` from client input.
 */
export const ensureCurrent = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("UNAUTHENTICATED");
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) {
      // Refresh name/email from the verified JWT when the token carries them
      // (see README: Clerk session-token claims). Role is never touched here.
      const name = identity.givenName ?? identity.nickname ?? identity.name;
      const patch: { displayName?: string; email?: string; updatedAt?: number } = {};
      if (name && firstName(name) !== existing.displayName) patch.displayName = firstName(name);
      if (identity.email && identity.email !== existing.email) patch.email = identity.email;
      if (Object.keys(patch).length) await ctx.db.patch(existing._id, { ...patch, updatedAt: Date.now() });
      return existing._id;
    }

    const id = await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName: firstName(identity.givenName ?? identity.nickname ?? identity.name),
      email: identity.email,
      role: "user",
      trustedLender: false,
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: "user", actorId: id, action: "user.created", entity: "user", entityId: id });
    return id;
  },
});

/** The caller's own profile. Role is returned only to drive UI, never trusted back. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getOptionalUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      displayName: user.displayName,
      role: normalizeRole(user.role),
      trustedLender: user.trustedLender,
    };
  },
});

// ---- Internal: only reachable from the signed Clerk webhook or the CLI -----

export const upsertFromClerk = internalMutation({
  args: {
    clerkId: v.string(),
    firstName: v.optional(v.string()),
    email: v.optional(v.string()),
    role: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // publicMetadata.role is only writable from Clerk's backend/dashboard,
    // so it is safe to trust here; anything unknown falls back to user.
    const role = args.role === "admin" ? "admin" : "user";
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", args.clerkId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        displayName: firstName(args.firstName) || existing.displayName,
        email: args.email ?? existing.email,
        role,
        updatedAt: Date.now(),
      });
      if (existing.role !== role) {
        await audit(ctx, { actor: "clerk", action: `user.role.${role}`, entity: "user", entityId: existing._id });
      }
      return existing._id;
    }
    const id = await ctx.db.insert("users", {
      clerkId: args.clerkId,
      displayName: firstName(args.firstName),
      email: args.email,
      role,
      trustedLender: false,
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: "clerk", action: "user.created", entity: "user", entityId: id });
    return id;
  },
});

/** Clerk `user.deleted`: drop personal data, keep the row so loan history stays intact. */
export const anonymiseFromClerk = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (!user) return;
    await ctx.db.patch(user._id, {
      displayName: "Former neighbour",
      email: undefined,
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: "clerk", action: "user.anonymised", entity: "user", entityId: user._id });
  },
});

/**
 * Bootstrap the first admin from the terminal:
 *   npx convex run users:setRole '{"clerkId":"user_...","role":"admin"}'
 * Prefer setting publicMetadata.role in Clerk; this is the fallback.
 */
export const setRole = internalMutation({
  args: { clerkId: v.string(), role: roleValidator },
  handler: async (ctx, { clerkId, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (!user) throw new Error("User not found");
    await ctx.db.patch(user._id, { role, updatedAt: Date.now() });
    await audit(ctx, { actor: "system", action: `user.role.${role}`, entity: "user", entityId: user._id });
  },
});

/** Used by notification actions: the one place an email is read. */
export const contactFor = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user) return null;
    return { displayName: user.displayName, email: user.email ?? null };
  },
});

/**
 * One-off migration after renaming roles member/moderator → user/admin.
 * Run once per deployment (dashboard → Functions → users:migrateRoles, or
 * `npx convex run users:migrateRoles`). Idempotent.
 */
export const migrateRoles = internalMutation({
  args: {},
  handler: async (ctx) => {
    let changed = 0;
    for (const user of await ctx.db.query("users").collect()) {
      const role = normalizeRole(user.role);
      if (role !== user.role) {
        await ctx.db.patch(user._id, { role });
        changed++;
      }
    }
    return { changed };
  },
});
