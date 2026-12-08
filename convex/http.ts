import { httpRouter } from "convex/server";
import { Webhook } from "svix";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "./lib/hmac";

const http = httpRouter();

const MAX_BODY_BYTES = 16 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Reads the raw body (signatures are computed over exact bytes), checks the
 * timestamp window and HMAC in constant time, then rejects an exact replay
 * of a signature already used. Returns the parsed JSON or an error Response.
 */
async function authenticateN8n(
  ctx: Parameters<Parameters<typeof httpAction>[0]>[0],
  request: Request,
): Promise<{ body: Record<string, unknown> } | { error: Response }> {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!secret) return { error: json(503, { error: "not_configured" }) };

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return { error: json(413, { error: "too_large" }) };

  const signature = request.headers.get(SIGNATURE_HEADER);
  const result = await verifySignature({
    secret,
    rawBody,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature,
  });
  if (!result.ok) {
    // Same response for every failure: do not tell an attacker which check failed.
    console.warn(`[webhooks/n8n] rejected: ${result.reason}`);
    return { error: json(401, { error: "invalid_signature" }) };
  }

  // Exact replay inside the window: acknowledge without doing anything again.
  // 200 (not 4xx) so a legitimate n8n retry of a request we already handled
  // is not reported as a failure; an attacker gains nothing from it.
  const fresh = await ctx.runMutation(internal.automation.consumeSignature, { signature: signature! });
  if (!fresh) return { error: json(200, { ok: true, duplicate: true, items: [] }) };

  try {
    const body: unknown = JSON.parse(rawBody || "{}");
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error();
    return { body: body as Record<string, unknown> };
  } catch {
    return { error: json(400, { error: "invalid_json" }) };
  }
}

/**
 * n8n -> Convex. Body: { type, ... }
 *   { type: "overdue.list" }                                  -> loans to remind today
 *   { type: "reminder.recorded", loanId, dateKey, status }    -> idempotent write-back
 *   { type: "loan.overdue", loanId }                          -> idempotent overdue flag
 */
http.route({
  path: "/webhooks/n8n",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticateN8n(ctx, request);
    if ("error" in auth) return auth.error;
    const { body } = auth;

    try {
      switch (body.type) {
        case "overdue.list": {
          return json(200, await ctx.runQuery(internal.automation.overdueForReminders, {}));
        }
        case "reminder.recorded": {
          const status = body.status === "sent" ? "sent" : body.status === "failed" ? "failed" : null;
          if (typeof body.loanId !== "string" || typeof body.dateKey !== "string" || !status)
            return json(400, { error: "invalid_payload" });
          const res = await ctx.runMutation(internal.automation.recordReminder, {
            loanId: body.loanId as Id<"loans">,
            dateKey: body.dateKey,
            status,
          });
          return json(res.ok ? 200 : 422, res);
        }
        case "loan.overdue": {
          if (typeof body.loanId !== "string") return json(400, { error: "invalid_payload" });
          const res = await ctx.runMutation(internal.automation.markOverdue, { loanId: body.loanId as Id<"loans"> });
          return json(res.ok ? 200 : 422, res);
        }
        default:
          return json(400, { error: "unknown_type" });
      }
    } catch {
      // e.g. a malformed id fails Convex's v.id() validator.
      return json(400, { error: "invalid_payload" });
    }
  }),
});

/**
 * Clerk -> Convex user sync, verified with Svix (Clerk's webhook signer).
 * Role comes from publicMetadata.role, which only Clerk's backend can set.
 */
http.route({
  path: "/webhooks/clerk",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.CLERK_WEBHOOK_SECRET;
    if (!secret) return json(503, { error: "not_configured" });

    const payload = await request.text();
    if (payload.length > 64 * 1024) return json(413, { error: "too_large" });

    type ClerkEvent = {
      type: string;
      data: {
        id: string;
        first_name?: string | null;
        username?: string | null;
        primary_email_address_id?: string | null;
        email_addresses?: { id: string; email_address: string }[];
        public_metadata?: { role?: unknown };
      };
    };

    let event: ClerkEvent;
    try {
      event = new Webhook(secret).verify(payload, {
        "svix-id": request.headers.get("svix-id") ?? "",
        "svix-timestamp": request.headers.get("svix-timestamp") ?? "",
        "svix-signature": request.headers.get("svix-signature") ?? "",
      }) as unknown as ClerkEvent;
    } catch {
      return json(401, { error: "invalid_signature" });
    }

    const { data } = event;
    switch (event.type) {
      case "user.created":
      case "user.updated": {
        const email =
          data.email_addresses?.find((e) => e.id === data.primary_email_address_id)?.email_address ??
          data.email_addresses?.[0]?.email_address;
        await ctx.runMutation(internal.users.upsertFromClerk, {
          clerkId: data.id,
          firstName: data.first_name ?? data.username ?? undefined,
          email,
          role: typeof data.public_metadata?.role === "string" ? data.public_metadata.role : undefined,
        });
        break;
      }
      case "user.deleted":
        await ctx.runMutation(internal.users.anonymiseFromClerk, { clerkId: data.id });
        break;
      default:
        break; // ignore other events
    }
    return json(200, { ok: true });
  }),
});

export default http;
