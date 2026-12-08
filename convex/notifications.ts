import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { SIGNATURE_HEADER, signPayload, TIMESTAMP_HEADER } from "./lib/hmac";
import { recipientFor } from "./lib/loanState";
import { automationKindValidator } from "./schema";

const MAX_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 10_000;

/** Exponential backoff: 10s, 20s, 40s. */
export function backoffMs(attempt: number): number {
  return 10_000 * 2 ** (attempt - 1);
}

/**
 * Builds the minimum payload n8n needs to notify ONE person: who to tell,
 * which tool, which dates. No addresses, no counterpart email, no ids of
 * other users.
 */
export const payloadFor = internalQuery({
  args: { loanId: v.id("loans"), event: v.string() },
  handler: async (ctx, { loanId, event }) => {
    const loan = await ctx.db.get(loanId);
    if (!loan) return null;
    const tool = await ctx.db.get(loan.toolId);
    const recipientId = recipientFor(event) === "owner" ? loan.ownerId : loan.borrowerId;
    const recipient = await ctx.db.get(recipientId);
    if (!tool || !recipient) return null;
    return {
      event,
      loanId: loan._id,
      status: loan.status,
      tool: { title: tool.title },
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipient: { firstName: recipient.displayName, email: recipient.email ?? null },
      sentAt: new Date().toISOString(),
    };
  },
});

export const recordEvent = internalMutation({
  args: { loanId: v.id("loans"), kind: automationKindValidator, event: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await ctx.db.insert("automationEvents", { ...args, at: Date.now() });
  },
});

/**
 * Outbound webhook (Convex -> n8n), scheduled by mutations after commit.
 * Retries with backoff via the scheduler instead of sleeping inside the action.
 */
export const send = internalAction({
  args: { loanId: v.id("loans"), event: v.string(), attempt: v.number() },
  handler: async (ctx, { loanId, event, attempt }) => {
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      console.warn(`[notifications] N8N_WEBHOOK_URL/SECRET not set; skipping ${event} for loan ${loanId}`);
      await ctx.runMutation(internal.notifications.recordEvent, { loanId, kind: "notification_failed", event });
      return;
    }

    const payload = await ctx.runQuery(internal.notifications.payloadFor, { loanId, event });
    if (!payload) return;

    const rawBody = JSON.stringify(payload);
    const { timestamp, signature } = await signPayload(secret, rawBody);

    let ok = false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: signature,
          "Idempotency-Key": `${loanId}:${event}`,
        },
        body: rawBody,
        signal: controller.signal,
      });
      clearTimeout(timer);
      ok = res.ok;
      if (!ok) console.warn(`[notifications] n8n responded ${res.status} for loan ${loanId} (${event})`);
    } catch (err) {
      console.warn(`[notifications] attempt ${attempt} failed for loan ${loanId}: ${(err as Error).name}`);
    }

    if (ok) {
      await ctx.runMutation(internal.notifications.recordEvent, { loanId, kind: "notification_sent", event });
    } else if (attempt < MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(backoffMs(attempt), internal.notifications.send, {
        loanId,
        event,
        attempt: attempt + 1,
      });
    } else {
      await ctx.runMutation(internal.notifications.recordEvent, { loanId, kind: "notification_failed", event });
    }
  },
});
