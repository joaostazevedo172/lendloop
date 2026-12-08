import { PICKUP_VISIBLE_STATUSES, type LoanStatus } from "./domain";

/**
 * Pickup instructions (exact address / handover notes) are revealed to the
 * borrower only once the owner has approved, and only while the loan is
 * active. Before approval and after return they are projected away.
 */
export function pickupInstructionsFor(
  viewer: "owner" | "borrower",
  status: LoanStatus,
  instructions: string,
): string | null {
  if (viewer === "owner") return instructions;
  return PICKUP_VISIBLE_STATUSES.includes(status) ? instructions : null;
}
