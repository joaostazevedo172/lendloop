import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { requireRole } from "./lib/auth";
import { todayKey } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { isOverdue } from "./lib/loanState";
import { fail } from "./lib/errors";

/**
 * Admin-only functions. Every handler starts with requireRole(ctx, "admin"),
 * so a regular user calling them directly (bypassing the UI) gets FORBIDDEN.
 */

export const openReports = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "admin");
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

/** Every listing that hasn't been removed, suspended ones first. Owner first name only. */
export const listings = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "admin");
    const tools = await ctx.db.query("tools").order("desc").take(200);
    const active = tools.filter((t) => t.removedAt === undefined);
    const rows = await Promise.all(
      active.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          title: t.title,
          category: t.category,
          status: t.status,
          suspended: t.suspended,
          suspendedReason: t.suspendedReason ?? null,
          owner: owner?.displayName ?? "Neighbour",
        };
      }),
    );
    return rows.sort((x, y) => Number(y.suspended) - Number(x.suspended));
  },
});

/**
 * Remove any listing (brief: "admin can remove any listing"). Soft delete so
 * loan history survives; open requests are cancelled and the tool is hidden.
 */
export const removeListing = mutation({
  args: { toolId: v.id("tools"), reason: v.string() },
  handler: async (ctx, { toolId, reason }) => {
    const admin = await requireRole(ctx, "admin");
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) fail("NOT_FOUND");
    const text = reason.trim().slice(0, LIMITS.reasonMax);
    if (text.length < 3) fail("INVALID_ARGUMENT", "Give a reason for removing the listing.");
    for (const status of ["pending", "approved"] as const) {
      const open = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
        .collect();
      for (const loan of open) {
        await ctx.db.patch(loan._id, { status: "cancelled", updatedAt: Date.now() });
        await ctx.scheduler.runAfter(0, internal.notifications.send, { loanId: loan._id, event: "loan.cancelled", attempt: 1 });
      }
    }
    await ctx.db.patch(toolId, { removedAt: Date.now(), status: "unavailable", suspended: true, suspendedReason: text });
    await audit(ctx, { actor: "user", actorId: admin._id, action: "tool.removed_by_admin", entity: "tool", entityId: toolId });
  },
});

export const setSuspended = mutation({
  args: { toolId: v.id("tools"), suspended: v.boolean(), reason: v.optional(v.string()) },
  handler: async (ctx, { toolId, suspended, reason }) => {
    const admin = await requireRole(ctx, "admin");
    const tool = await ctx.db.get(toolId);
    if (!tool) fail("NOT_FOUND");
    const text = reason?.trim().slice(0, LIMITS.reasonMax);
    if (suspended && !text) fail("INVALID_ARGUMENT", "Give a reason for the suspension.");
    await ctx.db.patch(toolId, { suspended, suspendedReason: suspended ? text : undefined });
    await audit(ctx, {
      actor: "user",
      actorId: admin._id,
      action: suspended ? "tool.suspended" : "tool.reinstated",
      entity: "tool",
      entityId: toolId,
    });
  },
});

export const resolveReport = mutation({
  args: { reportId: v.id("reports"), resolution: v.string() },
  handler: async (ctx, { reportId, resolution }) => {
    const admin = await requireRole(ctx, "admin");
    const report = await ctx.db.get(reportId);
    if (!report) fail("NOT_FOUND");
    if (report.status === "resolved") fail("CONFLICT", "This report is already resolved.");
    const text = resolution.trim();
    if (text.length < 3 || text.length > LIMITS.reasonMax) fail("INVALID_ARGUMENT", "Describe the resolution.");
    await ctx.db.patch(reportId, { status: "resolved", resolution: text, resolvedBy: admin._id });
    await audit(ctx, { actor: "user", actorId: admin._id, action: "report.resolved", entity: "report", entityId: reportId });
  },
});

/** All loans in the neighbourhood (latest first). No contact data. */
export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "admin");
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
          overdue: isOverdue(loan, todayKey()),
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
    const admin = await requireRole(ctx, "admin");
    const user = await ctx.db.get(userId);
    if (!user) fail("NOT_FOUND");
    await ctx.db.patch(userId, { trustedLender: trusted, updatedAt: Date.now() });
    await audit(ctx, {
      actor: "user",
      actorId: admin._id,
      action: trusted ? "user.trusted" : "user.untrusted",
      entity: "user",
      entityId: userId,
    });
  },
});

export const auditLog = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, "admin");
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
