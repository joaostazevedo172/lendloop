import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { requireUser } from "./lib/auth";
import { rangesOverlap, todayKey, validateLoanRange } from "./lib/dates";
import { BLOCKING_STATUSES, LIMITS } from "./lib/domain";
import { fail } from "./lib/errors";
import { allowedActions, nextStatus, NOTIFIED_ACTIONS, type LoanAction } from "./lib/loanState";
import { pickupInstructionsFor } from "./lib/privacy";

const RANGE_MESSAGES = {
  INVALID_FORMAT: "Invalid dates.",
  END_BEFORE_START: "The return date must be after the pickup date.",
  IN_PAST: "The pickup date can't be in the past.",
  TOO_LONG: "That's longer than this tool's maximum loan period.",
} as const;

/** True when [start,end] collides with an approved or picked-up loan of the tool. */
async function overlapsBlockingLoan(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  start: string,
  end: string,
  ignore?: Id<"loans">,
): Promise<boolean> {
  for (const status of BLOCKING_STATUSES) {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
      .collect();
    if (loans.some((l) => l._id !== ignore && rangesOverlap(start, end, l.startDate, l.endDate))) return true;
  }
  return false;
}

async function notify(ctx: MutationCtx, loanId: Id<"loans">, event: string) {
  // Scheduled after the transaction commits: an n8n outage never rolls back a loan.
  await ctx.scheduler.runAfter(0, internal.notifications.send, { loanId, event, attempt: 1 });
}

export const request = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, { toolId, startDate, endDate, message }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined || tool.suspended) fail("NOT_FOUND");
    if (tool.ownerId === user._id) fail("INVALID_ARGUMENT", "You can't borrow your own tool.");
    if (tool.status === "unavailable") fail("CONFLICT", "This tool is unavailable right now.");

    const range = validateLoanRange(startDate, endDate, tool.maxLoanDays);
    if (!range.ok) fail("INVALID_ARGUMENT", RANGE_MESSAGES[range.reason]);
    if (await overlapsBlockingLoan(ctx, toolId, startDate, endDate))
      fail("CONFLICT", "Someone already has this tool booked for these dates.");

    const mine = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .collect();
    if (mine.some((l) => l.borrowerId === user._id))
      fail("CONFLICT", "You already have a pending request for this tool.");

    const note = message?.trim().slice(0, LIMITS.messageMax) || undefined;
    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate,
      endDate,
      status: "pending",
      message: note,
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: "user", actorId: user._id, action: "loan.requested", entity: "loan", entityId: loanId });
    await notify(ctx, loanId, "loan.requested");
    return loanId;
  },
});

/**
 * Single entry point for every state change. The server decides whether the
 * caller is the owner or the borrower; the client only names the action.
 */
export const transition = mutation({
  args: {
    loanId: v.id("loans"),
    action: v.union(
      v.literal("approve"),
      v.literal("reject"),
      v.literal("cancel"),
      v.literal("pick_up"),
      v.literal("return"),
    ),
  },
  handler: async (ctx, { loanId, action }) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) fail("NOT_FOUND");

    const actor = loan.ownerId === user._id ? "owner" : loan.borrowerId === user._id ? "borrower" : null;
    if (!actor) fail("FORBIDDEN");

    const result = nextStatus(loan.status, action, actor);
    if (!result.ok) fail(result.reason, result.reason === "FORBIDDEN" ? undefined : "That action isn't allowed for the current status.");

    const tool = await ctx.db.get(loan.toolId);
    if (!tool) fail("NOT_FOUND");

    if (action === "approve") {
      if (tool.suspended || tool.removedAt !== undefined) fail("CONFLICT", "This listing is not active.");
      if (await overlapsBlockingLoan(ctx, loan.toolId, loan.startDate, loan.endDate, loan._id))
        fail("CONFLICT", "Another loan is already approved for these dates.");
    }

    await ctx.db.patch(loanId, { status: result.to, updatedAt: Date.now() });
    if (action === "pick_up") await ctx.db.patch(tool._id, { status: "borrowed" });
    if (action === "return") {
      await ctx.db.patch(loanId, { overdueAt: undefined });
      if (tool.status === "borrowed") await ctx.db.patch(tool._id, { status: "available" });
    }

    await audit(ctx, { actor: "user", actorId: user._id, action: `loan.${result.to}`, entity: "loan", entityId: loanId });
    if (NOTIFIED_ACTIONS.includes(action)) await notify(ctx, loanId, `loan.${result.to}`);
    return result.to;
  },
});

async function automationFor(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(5);
  return events.map((e) => ({ kind: e.kind, event: e.event ?? null, at: e.at }));
}

function isOverdue(loan: Doc<"loans">): boolean {
  return loan.status === "picked_up" && (loan.overdueAt !== undefined || loan.endDate < todayKey());
}

/** Loans I asked for. Pickup instructions appear only once approved. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(100);
    return await Promise.all(
      loans.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        const owner = await ctx.db.get(loan.ownerId);
        return {
          _id: loan._id,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          overdue: isOverdue(loan),
          tool: { title: tool?.title ?? "Removed tool", region: tool?.region ?? "" },
          counterpart: owner?.displayName ?? "Neighbour",
          pickupInstructions: tool ? pickupInstructionsFor("borrower", loan.status, tool.pickupInstructions) : null,
          actions: allowedActions(loan.status, "borrower") as LoanAction[],
          automation: await automationFor(ctx, loan._id),
        };
      }),
    );
  },
});

/** Requests on my tools. */
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(100);
    return await Promise.all(
      loans.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        const borrower = await ctx.db.get(loan.borrowerId);
        return {
          _id: loan._id,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          message: loan.message ?? null,
          overdue: isOverdue(loan),
          tool: { title: tool?.title ?? "Removed tool", region: tool?.region ?? "" },
          counterpart: borrower?.displayName ?? "Neighbour",
          actions: allowedActions(loan.status, "owner") as LoanAction[],
          automation: await automationFor(ctx, loan._id),
        };
      }),
    );
  },
});

/** Either party can escalate a loan to the moderators. */
export const openDispute = mutation({
  args: { loanId: v.id("loans"), reason: v.string() },
  handler: async (ctx, { loanId, reason }) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) fail("NOT_FOUND");
    if (loan.ownerId !== user._id && loan.borrowerId !== user._id) fail("FORBIDDEN");
    if (loan.status === "pending" || loan.status === "cancelled" || loan.status === "rejected")
      fail("INVALID_ARGUMENT", "Disputes only apply to approved loans.");
    const text = reason.trim();
    if (text.length < 5 || text.length > LIMITS.reasonMax) fail("INVALID_ARGUMENT", "Describe the problem (5–500 characters).");
    const id = await ctx.db.insert("reports", {
      kind: "dispute",
      toolId: loan.toolId,
      loanId,
      reporterId: user._id,
      reason: text,
      status: "open",
      createdAt: Date.now(),
    });
    await audit(ctx, { actor: "user", actorId: user._id, action: "dispute.opened", entity: "report", entityId: id });
  },
});
