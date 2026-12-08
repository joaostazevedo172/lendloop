import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { LIMITS } from "./lib/domain";
import { fail } from "./lib/errors";

/**
 * Moderator-only functions. Every handler starts with requireRole, so a
 * member calling them directly (bypassing the UI) gets FORBIDDEN.
 */

export const openReports = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "moderator");
    const reports = await ctx.db
      .query("reports")
      .withIndex("by_status", (q) => q.eq("status", "open"))
      .order("desc")
      .take(100);
    return await Promise.all(
      reports.map(async (r) => {
        const tool = await ctx.db.get(r.toolId);
        const reporter = await ctx.db.get(r.reporterId);
        return {
          _id: r._id,
          kind: r.kind,
          reason: r.reason,
          createdAt: r.createdAt,
          loanId: r.loanId ?? null,
          tool: tool
            ? { _id: tool._id, title: tool.title, suspended: tool.suspended, removed: tool.removedAt !== undefined }
            : null,
          reporter: reporter?.displayName ?? "Neighbour",
        };
      }),
    );
  },
});

export const suspendedTools = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "moderator");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_suspended_category", (q) => q.eq("suspended", true))
      .take(100);
    return tools.map((t) => ({
      _id: t._id,
      title: t.title,
      category: t.category,
      suspendedReason: t.suspendedReason ?? null,
    }));
  },
});

export const setSuspended = mutation({
  args: { toolId: v.id("tools"), suspended: v.boolean(), reason: v.optional(v.string()) },
  handler: async (ctx, { toolId, suspended, reason }) => {
    const mod = await requireRole(ctx, "moderator");
    const tool = await ctx.db.get(toolId);
    if (!tool) fail("NOT_FOUND");
    const text = reason?.trim().slice(0, LIMITS.reasonMax);
    if (suspended && !text) fail("INVALID_ARGUMENT", "Give a reason for the suspension.");
    await ctx.db.patch(toolId, { suspended, suspendedReason: suspended ? text : undefined });
    await audit(ctx, {
      actor: "user",
      actorId: mod._id,
      action: suspended ? "tool.suspended" : "tool.reinstated",
      entity: "tool",
      entityId: toolId,
    });
  },
});

export const resolveReport = mutation({
  args: { reportId: v.id("reports"), resolution: v.string() },
  handler: async (ctx, { reportId, resolution }) => {
    const mod = await requireRole(ctx, "moderator");
    const report = await ctx.db.get(reportId);
    if (!report) fail("NOT_FOUND");
    if (report.status === "resolved") fail("CONFLICT", "This report is already resolved.");
    const text = resolution.trim();
    if (text.length < 3 || text.length > LIMITS.reasonMax) fail("INVALID_ARGUMENT", "Describe the resolution.");
    await ctx.db.patch(reportId, { status: "resolved", resolution: text, resolvedBy: mod._id });
    await audit(ctx, { actor: "user", actorId: mod._id, action: "report.resolved", entity: "report", entityId: reportId });
  },
});

/** All loans in the neighbourhood (latest first). No contact data. */
export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "moderator");
    const loans = await ctx.db.query("loans").order("desc").take(100);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          overdue: loan.overdueAt !== undefined,
          tool: tool?.title ?? "—",
          owner: owner ? { _id: owner._id, displayName: owner.displayName, trustedLender: owner.trustedLender } : null,
          borrower: borrower?.displayName ?? "—",
        };
      }),
    );
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    const mod = await requireRole(ctx, "moderator");
    const user = await ctx.db.get(userId);
    if (!user) fail("NOT_FOUND");
    await ctx.db.patch(userId, { trustedLender: trusted, updatedAt: Date.now() });
    await audit(ctx, {
      actor: "user",
      actorId: mod._id,
      action: trusted ? "user.trusted" : "user.untrusted",
      entity: "user",
      entityId: userId,
    });
  },
});

export const auditLog = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "moderator");
    const logs = await ctx.db.query("auditLogs").withIndex("by_at").order("desc").take(50);
    return await Promise.all(
      logs.map(async (l) => {
        const actor = l.actorId ? await ctx.db.get(l.actorId) : null;
        return {
          _id: l._id,
          at: l.at,
          action: l.action,
          entity: l.entity,
          entityId: l.entityId,
          actor: actor?.displayName ?? l.actor,
        };
      }),
    );
  },
});
