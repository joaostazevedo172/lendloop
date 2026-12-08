import { describe, expect, it } from "vitest";
import { rangesOverlap, validateLoanRange } from "../convex/lib/dates";
import { allowedActions, isOverdue, nextStatus, recipientFor } from "../convex/lib/loanState";
import { pickupInstructionsFor } from "../convex/lib/privacy";

describe("loan state machine", () => {
  it("follows the happy path pending → approved → picked_up → returned", () => {
    expect(nextStatus("pending", "approve", "owner")).toEqual({ ok: true, to: "approved" });
    expect(nextStatus("approved", "pick_up", "owner")).toEqual({ ok: true, to: "picked_up" });
    expect(nextStatus("picked_up", "return", "owner")).toEqual({ ok: true, to: "returned" });
  });

  it("lets the owner reject and only the borrower cancel while pending", () => {
    expect(nextStatus("pending", "reject", "owner")).toEqual({ ok: true, to: "rejected" });
    expect(nextStatus("pending", "cancel", "borrower")).toEqual({ ok: true, to: "cancelled" });
    expect(nextStatus("pending", "cancel", "owner")).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(nextStatus("pending", "approve", "borrower")).toEqual({ ok: false, reason: "FORBIDDEN" });
  });

  it("blocks invalid transitions", () => {
    expect(nextStatus("approved", "cancel", "borrower")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(nextStatus("pending", "return", "owner")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(nextStatus("approved", "return", "owner")).toEqual({ ok: true, to: "returned" });
    expect(nextStatus("approved", "return", "borrower")).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(nextStatus("returned", "approve", "owner")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(nextStatus("rejected", "approve", "owner")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
  });

  it("lists only the actions each side may take", () => {
    expect(allowedActions("pending", "owner").sort()).toEqual(["approve", "reject"]);
    expect(allowedActions("pending", "borrower")).toEqual(["cancel"]);
    expect(allowedActions("returned", "owner")).toEqual([]);
  });
});

describe("overdue and notification routing", () => {
  it("treats approved and picked-up loans past their end date as overdue", () => {
    expect(isOverdue({ status: "approved", endDate: "2026-12-01" }, "2026-12-07")).toBe(true);
    expect(isOverdue({ status: "picked_up", endDate: "2026-12-01" }, "2026-12-07")).toBe(true);
    expect(isOverdue({ status: "returned", endDate: "2026-12-01" }, "2026-12-07")).toBe(false);
    expect(isOverdue({ status: "approved", endDate: "2026-12-09" }, "2026-12-07")).toBe(false);
  });
  it("notifies the other side of the loan", () => {
    expect(recipientFor("loan.requested")).toBe("owner");
    expect(recipientFor("loan.cancelled")).toBe("owner");
    expect(recipientFor("loan.approved")).toBe("borrower");
    expect(recipientFor("loan.returned")).toBe("borrower");
  });
});

describe("dates", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  it("validates loan ranges", () => {
    expect(validateLoanRange("2026-12-08", "2026-12-10", 7, now)).toEqual({ ok: true });
    expect(validateLoanRange("2026-12-10", "2026-12-08", 7, now)).toEqual({ ok: false, reason: "END_BEFORE_START" });
    expect(validateLoanRange("2026-12-01", "2026-12-08", 30, now)).toEqual({ ok: false, reason: "IN_PAST" });
    expect(validateLoanRange("2026-12-08", "2026-12-20", 7, now)).toEqual({ ok: false, reason: "TOO_LONG" });
    expect(validateLoanRange("2026-02-30", "2026-03-01", 7, now)).toEqual({ ok: false, reason: "INVALID_FORMAT" });
  });
  it("detects inclusive overlaps", () => {
    expect(rangesOverlap("2026-12-01", "2026-12-05", "2026-12-05", "2026-12-07")).toBe(true);
    expect(rangesOverlap("2026-12-01", "2026-12-04", "2026-12-05", "2026-12-07")).toBe(false);
  });
});

describe("pickup instructions privacy", () => {
  it("hides the address from the borrower until approved and after return", () => {
    expect(pickupInstructionsFor("borrower", "pending", "Rua X, 10")).toBeNull();
    expect(pickupInstructionsFor("borrower", "approved", "Rua X, 10")).toBe("Rua X, 10");
    expect(pickupInstructionsFor("borrower", "picked_up", "Rua X, 10")).toBe("Rua X, 10");
    expect(pickupInstructionsFor("borrower", "returned", "Rua X, 10")).toBeNull();
    expect(pickupInstructionsFor("owner", "pending", "Rua X, 10")).toBe("Rua X, 10");
  });
});
