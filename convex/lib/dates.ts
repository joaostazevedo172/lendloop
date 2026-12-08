/** ISO calendar dates (YYYY-MM-DD) compare correctly as strings. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function todayKey(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Inclusive number of days between two ISO dates. */
export function daysInclusive(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Two inclusive date ranges overlap. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export type RangeCheck =
  | { ok: true }
  | { ok: false; reason: "INVALID_FORMAT" | "END_BEFORE_START" | "IN_PAST" | "TOO_LONG" };

export function validateLoanRange(
  start: string,
  end: string,
  maxDays: number,
  now: number = Date.now(),
): RangeCheck {
  if (!isIsoDate(start) || !isIsoDate(end)) return { ok: false, reason: "INVALID_FORMAT" };
  if (end < start) return { ok: false, reason: "END_BEFORE_START" };
  // Users pick dates in their local calendar; allow the earliest time zone
  // (UTC-12) so "today" in Brazil at 22:00 is not rejected as yesterday in UTC.
  if (start < todayKey(now - 12 * 3_600_000)) return { ok: false, reason: "IN_PAST" };
  if (daysInclusive(start, end) > maxDays) return { ok: false, reason: "TOO_LONG" };
  return { ok: true };
}
