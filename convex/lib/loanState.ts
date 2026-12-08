import { ACTIVE_STATUSES, type LoanStatus } from "./domain";

/**
 * Loan state machine. Pure, so it is unit-tested without Convex.
 *
 *   pending ──approve──▶ approved ──pick_up──▶ picked_up ──return──▶ returned
 *      │ └──reject───▶ rejected     └────────────return────────────▶ returned
 *      └──cancel───▶ cancelled
 *
 * `pick_up` is optional: an owner can mark an approved loan returned directly.
 *
 * `actor` says which side of the loan may fire each transition.
 */
export type LoanAction = "approve" | "reject" | "cancel" | "pick_up" | "return";
export type LoanActor = "owner" | "borrower";

type Transition = { from: readonly LoanStatus[]; to: LoanStatus; actor: LoanActor };

export const TRANSITIONS: Record<LoanAction, Transition> = {
  approve: { from: ["pending"], to: "approved", actor: "owner" },
  reject: { from: ["pending"], to: "rejected", actor: "owner" },
  cancel: { from: ["pending"], to: "cancelled", actor: "borrower" },
  pick_up: { from: ["approved"], to: "picked_up", actor: "owner" },
  return: { from: ["approved", "picked_up"], to: "returned", actor: "owner" },
};

export const TERMINAL: readonly LoanStatus[] = ["rejected", "returned", "cancelled"];

export type TransitionResult =
  | { ok: true; to: LoanStatus }
  | { ok: false; reason: "INVALID_TRANSITION" | "FORBIDDEN" };

export function nextStatus(current: LoanStatus, action: LoanAction, actor: LoanActor): TransitionResult {
  const t = TRANSITIONS[action];
  if (!t.from.includes(current)) return { ok: false, reason: "INVALID_TRANSITION" };
  if (t.actor !== actor) return { ok: false, reason: "FORBIDDEN" };
  return { ok: true, to: t.to };
}

export function allowedActions(current: LoanStatus, actor: LoanActor): LoanAction[] {
  return (Object.keys(TRANSITIONS) as LoanAction[]).filter(
    (a) => TRANSITIONS[a].from.includes(current) && TRANSITIONS[a].actor === actor,
  );
}

/** Every status change is forwarded to n8n (the brief asks for create + any status change). */
export const NOTIFIED_ACTIONS: readonly LoanAction[] = ["approve", "reject", "cancel", "pick_up", "return"];

/** Who should hear about each event: the other side of the loan. */
export function recipientFor(event: string): LoanActor {
  return event === "loan.requested" || event === "loan.cancelled" ? "owner" : "borrower";
}

/** A loan is overdue while it is still out (approved or picked up) after its end date. */
export function isOverdue(loan: { status: LoanStatus; endDate: string; overdueAt?: number }, today: string): boolean {
  return ACTIVE_STATUSES.includes(loan.status) && (loan.overdueAt !== undefined || loan.endDate < today);
}
