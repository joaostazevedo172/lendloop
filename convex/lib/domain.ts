/**
 * Pure domain constants shared by Convex functions and the Next.js UI.
 * No Convex runtime imports here so the browser bundle stays small.
 */
export const CATEGORIES = [
  { value: "power_tools", label: "Power tools" },
  { value: "gardening", label: "Gardening" },
  { value: "hand_tools", label: "Hand tools" },
  { value: "ladders", label: "Ladders" },
  { value: "cleaning", label: "Cleaning" },
  { value: "other", label: "Other" },
] as const;

export type Category = (typeof CATEGORIES)[number]["value"];
export type Role = "user" | "admin";

/** Maps stored values (incl. pre-rename `member`/`moderator`) to the current roles. */
export function normalizeRole(stored: string): Role {
  return stored === "admin" || stored === "moderator" ? "admin" : "user";
}

export const CONDITIONS = [
  { value: "new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "worn", label: "Well used" },
] as const;
export type Condition = (typeof CONDITIONS)[number]["value"];
export type ToolStatus = "available" | "borrowed" | "unavailable";
export type LoanStatus = "pending" | "approved" | "rejected" | "picked_up" | "returned" | "cancelled";

export const LOAN_STATUS_LABEL: Record<LoanStatus, string> = {
  pending: "Awaiting reply",
  approved: "Approved",
  rejected: "Declined",
  picked_up: "Picked up",
  returned: "Returned",
  cancelled: "Cancelled",
};

export const TOOL_STATUS_LABEL: Record<ToolStatus, string> = {
  available: "Available",
  borrowed: "On loan",
  unavailable: "Unavailable",
};

export const LIMITS = {
  titleMax: 80,
  descriptionMax: 1000,
  pickupMax: 500,
  regionMax: 60,
  reasonMax: 500,
  messageMax: 300,
  maxLoanDaysMax: 60,
} as const;

/** Statuses in which a loan is "out" and can become overdue. */
export const ACTIVE_STATUSES: readonly LoanStatus[] = ["approved", "picked_up"];

/** Statuses in which a loan blocks the tool's calendar. */
export const BLOCKING_STATUSES: readonly LoanStatus[] = ["approved", "picked_up"];

/** Statuses in which the borrower may see the pickup address. */
export const PICKUP_VISIBLE_STATUSES: readonly LoanStatus[] = ["approved", "picked_up"];
