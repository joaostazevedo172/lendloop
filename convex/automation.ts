import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { audit } from "./lib/audit";
import { isIsoDate, todayKey } from "./lib/dates";
import { ACTIVE_STATUSES } from "./lib/domain";
import { MAX_SKEW_SECONDS } from "./lib/hmac";

/**
 * Internal functions behind the signed n8n HTTP endpoints. None of these is
 * callable from a browser; http.ts verifies the HMAC before calling them.
 */

/** Loans past their end date that are still out. Minimal fields for a reminder. */
export const overdueForReminders = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayKey();
    const loans = [];
    for (const status of ACTIVE_STATUSES) {
      loans.push(
        ...(await ctx.db
          .query("loans")
          .withIndex("by_status_endDate", (q) => q.eq("status", status).lt("endDate", today))
          .take(200)),
      );
    }
    const items = await Promise.all(
      loans.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        const borrower = await ctx.db.get(loan.borrowerId);
        if (!tool || !borrower?.email) return null;
        return {
          loanId: loan._id,
          toolTitle: tool.title,
          endDate: loan.endDate,
          borrower: { firstName: borrower.displayName, email: borrower.email },
        };
      }),
    );
    return { dateKey: today, items: items.filter((i) => i !== null) };
  },
});

/** Idempotent: at most one reminder per loan per day, whatever n8n retries. */
export const recordReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    dateKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
  },
  handler: async (ctx, { loanId, dateKey, status }) => {
    if (!isIsoDate(dateKey)) return { ok: false as const, error: "BAD_DATE" };
    const loan = await ctx.db.get(loanId);
    if (!loan) return { ok: false as const, error: "NOT_FOUND" };

    const idempotencyKey = `${loanId}:${dateKey}`;
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing) return { ok: true as const, duplicate: true };

    await ctx.db.insert("reminders", { loanId, dateKey, idempotencyKey, status, at: Date.now() });
    await ctx.db.insert("automationEvents", {
      loanId,
      kind: status === "sent" ? "reminder_sent" : "reminder_failed",
      event: "loan.reminder",
      at: Date.now(),
    });
    await audit(ctx, { actor: "n8n", action: `reminder.${status}`, entity: "loan", entityId: loanId });
    return { ok: true as const, duplicate: false };
  },
});

/** Idempotent overdue flag. Only loans that are actually out can be flagged. */
export const markOverdue = internalMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan) return { ok: false as const, error: "NOT_FOUND" };
    if (!ACTIVE_STATUSES.includes(loan.status)) return { ok: false as const, error: "NOT_ACTIVE" };
    if (loan.overdueAt !== undefined) return { ok: true as const, duplicate: true };
    await ctx.db.patch(loanId, { overdueAt: Date.now() });
    await ctx.db.insert("automationEvents", { loanId, kind: "marked_overdue", event: "loan.overdue", at: Date.now() });
    await audit(ctx, { actor: "n8n", action: "loan.overdue", entity: "loan", entityId: loanId });
    return { ok: true as const, duplicate: false };
  },
});

/**
 * Replay guard inside the 5-minute window: each signature is accepted once.
 * Returns false if it was already seen. Old receipts are pruned on the way.
 */
export const consumeSignature = internalMutation({
  args: { signature: v.string() },
  handler: async (ctx, { signature }) => {
    const seen = await ctx.db
      .query("webhookReceipts")
      .withIndex("by_signature", (q) => q.eq("signature", signature))
      .first();
    if (seen) return false;
    await ctx.db.insert("webhookReceipts", { signature, at: Date.now() });

    const cutoff = Date.now() - 2 * MAX_SKEW_SECONDS * 1000;
    const stale = await ctx.db
      .query("webhookReceipts")
      .withIndex("by_at", (q) => q.lt("at", cutoff))
      .take(50);
    for (const r of stale) await ctx.db.delete(r._id);
    return true;
  },
});
