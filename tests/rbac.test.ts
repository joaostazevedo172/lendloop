/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { canManage, hasRole } from "../convex/lib/auth";
import schema from "../convex/schema";

const modules = import.meta.glob(["../convex/**/*.ts", "../convex/_generated/*.js", "!../convex/**/*.d.ts"]);

const ANA = { subject: "user_ana", givenName: "Ana", email: "ana@example.com" };
const BRUNO = { subject: "user_bruno", givenName: "Bruno", email: "bruno@example.com" };
const CARLA = { subject: "user_carla", givenName: "Carla", email: "carla@example.com" };
const MOD = { subject: "user_mod", givenName: "Marta", email: "mod@example.com" };

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const t = convexTest(schema, modules);
  for (const who of [ANA, BRUNO, CARLA, MOD]) await t.withIdentity(who).mutation(api.users.ensureCurrent, {});
  await t.mutation(internal.users.setRole, { clerkId: MOD.subject, role: "moderator" });
  const toolId = await t.withIdentity(ANA).mutation(api.tools.create, {
    title: "Furadeira de impacto",
    description: "Com jogo de brocas",
    category: "power_tools",
    maxLoanDays: 7,
    pickupInstructions: "Rua das Acácias, 123, apto 4",
    region: "Quadra 12",
  });
  return { t, toolId };
}

function expectCode(promise: Promise<unknown>, code: string) {
  return expect(promise).rejects.toMatchObject({ data: { code } });
}

describe("pure RBAC rules", () => {
  const owner = { _id: "u1" as Id<"users">, role: "member" as const };
  const other = { _id: "u2" as Id<"users">, role: "member" as const };
  const mod = { _id: "u3" as Id<"users">, role: "moderator" as const };
  it("moderator satisfies member, member never satisfies moderator", () => {
    expect(hasRole(mod, "member")).toBe(true);
    expect(hasRole(owner, "moderator")).toBe(false);
  });
  it("canManage = owner or moderator", () => {
    const resource = { ownerId: owner._id };
    expect(canManage(owner, resource)).toBe(true);
    expect(canManage(mod, resource)).toBe(true);
    expect(canManage(other, resource)).toBe(false);
  });
});

describe("RBAC and ownership enforced in Convex", () => {
  it("rejects anonymous writes", async () => {
    const { t, toolId } = await setup();
    await expectCode(t.mutation(api.tools.remove, { toolId }), "UNAUTHENTICATED");
    await expectCode(t.mutation(api.loans.request, { toolId, startDate: tomorrow(), endDate: tomorrow() }), "UNAUTHENTICATED");
  });

  it("only the owner can edit or remove a tool", async () => {
    const { t, toolId } = await setup();
    await expectCode(
      t.withIdentity(BRUNO).mutation(api.tools.update, {
        toolId,
        title: "Hacked",
        description: "",
        category: "other",
        maxLoanDays: 1,
        pickupInstructions: "x",
        region: "y",
      }),
      "FORBIDDEN",
    );
    await expectCode(t.withIdentity(BRUNO).mutation(api.tools.remove, { toolId }), "FORBIDDEN");
    // Moderators moderate (suspend), they do not edit other people's listings.
    await expectCode(t.withIdentity(MOD).mutation(api.tools.remove, { toolId }), "FORBIDDEN");
  });

  it("only the owner approves; only the borrower cancels; strangers do nothing", async () => {
    const { t, toolId } = await setup();
    const loanId = await t.withIdentity(BRUNO).mutation(api.loans.request, { toolId, startDate: tomorrow(), endDate: inDays(3) });
    await expectCode(t.withIdentity(BRUNO).mutation(api.loans.transition, { loanId, action: "approve" }), "FORBIDDEN");
    await expectCode(t.withIdentity(CARLA).mutation(api.loans.transition, { loanId, action: "approve" }), "FORBIDDEN");
    await expectCode(t.withIdentity(CARLA).mutation(api.loans.transition, { loanId, action: "cancel" }), "FORBIDDEN");
    await expectCode(t.withIdentity(ANA).mutation(api.loans.transition, { loanId, action: "cancel" }), "FORBIDDEN");
    expect(await t.withIdentity(ANA).mutation(api.loans.transition, { loanId, action: "approve" })).toBe("approved");
    await expectCode(t.withIdentity(BRUNO).mutation(api.loans.transition, { loanId, action: "cancel" }), "INVALID_TRANSITION");
  });

  it("prevents overlapping reservations while a loan is approved", async () => {
    const { t, toolId } = await setup();
    const first = await t.withIdentity(BRUNO).mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(4) });
    const second = await t.withIdentity(CARLA).mutation(api.loans.request, { toolId, startDate: inDays(3), endDate: inDays(5) });
    await t.withIdentity(ANA).mutation(api.loans.transition, { loanId: first, action: "approve" });
    await expectCode(t.withIdentity(ANA).mutation(api.loans.transition, { loanId: second, action: "approve" }), "CONFLICT");
    await expectCode(
      t.withIdentity(MOD).mutation(api.loans.request, { toolId, startDate: inDays(2), endDate: inDays(2) }),
      "CONFLICT",
    );
    // A non-overlapping window is still fine.
    await t.withIdentity(BRUNO).mutation(api.loans.request, { toolId, startDate: inDays(5), endDate: inDays(6) });
  });

  it("members cannot call moderator functions", async () => {
    const { t, toolId } = await setup();
    await expectCode(t.withIdentity(BRUNO).query(api.moderation.allLoans, {}), "FORBIDDEN");
    await expectCode(t.withIdentity(BRUNO).query(api.moderation.auditLog, {}), "FORBIDDEN");
    await expectCode(
      t.withIdentity(BRUNO).mutation(api.moderation.setSuspended, { toolId, suspended: true, reason: "spam" }),
      "FORBIDDEN",
    );
    // A moderator can.
    await t.withIdentity(MOD).mutation(api.moderation.setSuspended, { toolId, suspended: true, reason: "Anúncio impróprio" });
    expect(await t.query(api.tools.catalog, {})).toHaveLength(0);
  });
});

describe("privacy by design", () => {
  it("the public catalogue never exposes contact data or pickup instructions", async () => {
    const { t } = await setup();
    const [tool] = await t.query(api.tools.catalog, {});
    expect(tool).toBeDefined();
    const serialised = JSON.stringify(tool);
    expect(serialised).not.toContain("Rua das Acácias");
    expect(serialised).not.toContain("ana@example.com");
    expect(serialised).not.toContain("user_ana");
    expect(tool!.owner).toEqual({ displayName: "Ana", trustedLender: false });
    expect(tool!.region).toBe("Quadra 12");
  });

  it("pickup instructions reach the borrower only once approved", async () => {
    const { t, toolId } = await setup();
    const loanId = await t.withIdentity(BRUNO).mutation(api.loans.request, { toolId, startDate: tomorrow(), endDate: inDays(2) });
    let [loan] = await t.withIdentity(BRUNO).query(api.loans.mine, {});
    expect(loan!.pickupInstructions).toBeNull();
    await t.withIdentity(ANA).mutation(api.loans.transition, { loanId, action: "approve" });
    [loan] = await t.withIdentity(BRUNO).query(api.loans.mine, {});
    expect(loan!.pickupInstructions).toBe("Rua das Acácias, 123, apto 4");
  });
});

describe("idempotent n8n write-backs", () => {
  it("records at most one reminder per loan per day", async () => {
    const { t, toolId } = await setup();
    const loanId = await t.withIdentity(BRUNO).mutation(api.loans.request, { toolId, startDate: tomorrow(), endDate: inDays(2) });
    const first = await t.mutation(internal.automation.recordReminder, { loanId, dateKey: "2026-12-10", status: "sent" });
    const second = await t.mutation(internal.automation.recordReminder, { loanId, dateKey: "2026-12-10", status: "sent" });
    expect(first).toEqual({ ok: true, duplicate: false });
    expect(second).toEqual({ ok: true, duplicate: true });
    const reminders = await t.run((ctx) => ctx.db.query("reminders").collect());
    expect(reminders).toHaveLength(1);
  });

  it("accepts each inbound signature only once", async () => {
    const { t } = await setup();
    expect(await t.mutation(internal.automation.consumeSignature, { signature: "abc" })).toBe(true);
    expect(await t.mutation(internal.automation.consumeSignature, { signature: "abc" })).toBe(false);
  });
});
