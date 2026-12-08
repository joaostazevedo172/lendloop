/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { signPayload } from "../convex/lib/hmac";
import schema from "../convex/schema";

const modules = import.meta.glob(["../convex/**/*.ts", "../convex/_generated/*.js", "!../convex/**/*.d.ts"]);
const SECRET = "inbound-test-secret";

async function signedInit(body: unknown, timestamp?: number): Promise<RequestInit> {
  const raw = JSON.stringify(body);
  const { timestamp: ts, signature } = await signPayload(SECRET, raw, timestamp);
  return {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-LendLoop-Timestamp": ts, "X-LendLoop-Signature": signature },
    body: raw,
  };
}

async function seedPickedUpLoan() {
  const t = convexTest(schema, modules);
  const ana = { subject: "user_ana", givenName: "Ana", email: "ana@example.com" };
  const bruno = { subject: "user_bruno", givenName: "Bruno", email: "bruno@example.com" };
  await t.withIdentity(ana).mutation(api.users.ensureCurrent, {});
  await t.withIdentity(bruno).mutation(api.users.ensureCurrent, {});
  const toolId = await t.withIdentity(ana).mutation(api.tools.create, {
    title: "Escada 6 degraus",
    description: "",
    category: "ladders",
    condition: "good",
    maxLoanDays: 5,
    pickupInstructions: "Portaria do prédio azul",
    region: "Vila Romana",
  });
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const loanId = await t.withIdentity(bruno).mutation(api.loans.request, { toolId, startDate: tomorrow, endDate: tomorrow });
  await t.withIdentity(ana).mutation(api.loans.transition, { loanId, action: "approve" });
  await t.withIdentity(ana).mutation(api.loans.transition, { loanId, action: "pick_up" });
  return { t, loanId };
}

describe("POST /webhooks/n8n", () => {
  beforeEach(() => vi.stubEnv("N8N_WEBHOOK_SECRET", SECRET));
  afterEach(() => vi.unstubAllEnvs());

  it("rejects unsigned, wrongly signed and expired requests with 401", async () => {
    const { t, loanId } = await seedPickedUpLoan();
    const body = { type: "loan.overdue", loanId };
    expect((await t.fetch("/webhooks/n8n", { method: "POST", body: JSON.stringify(body) })).status).toBe(401);

    const forged = await signedInit(body);
    (forged.headers as Record<string, string>)["X-LendLoop-Signature"] = "0".repeat(64);
    expect((await t.fetch("/webhooks/n8n", forged)).status).toBe(401);

    const expired = await signedInit(body, Math.floor(Date.now() / 1000) - 301);
    expect((await t.fetch("/webhooks/n8n", expired)).status).toBe(401);
  });

  it("accepts a valid signature and treats an exact replay as a no-op", async () => {
    const { t, loanId } = await seedPickedUpLoan();
    const init = await signedInit({ type: "loan.overdue", loanId });
    const first = await t.fetch("/webhooks/n8n", init);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, duplicate: false });

    const replay = await t.fetch("/webhooks/n8n", init);
    expect(await replay.json()).toMatchObject({ duplicate: true });
    const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(events.filter((e) => e.kind === "marked_overdue")).toHaveLength(1);
  });

  it("returns 400 for a malformed loan id instead of crashing", async () => {
    const { t } = await seedPickedUpLoan();
    const res = await t.fetch("/webhooks/n8n", await signedInit({ type: "loan.overdue", loanId: "not-an-id" }));
    expect([400, 422]).toContain(res.status);
  });
});
