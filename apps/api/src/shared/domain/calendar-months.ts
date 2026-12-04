/**
 * Phase 05 — calendar-month recurrence for maintenance schedules.
 *
 * Rule (documented in DECISION_REGISTER): due date n = anchor + n × interval CALENDAR months,
 * always computed from the ORIGINAL anchor (never from the previous due date), and clamped to the
 * last day of the target month when the anchor day does not exist there.
 *   Jan 1  → Apr 1 → Jul 1 → Oct 1 → Jan 1 (never "+90 days")
 *   Jan 31 → Apr 30 → Jul 31 → Oct 31 → Jan 31 (no drift to the 30th)
 *   Nov 30 → Feb 28 / Feb 29 (leap year) → May 30 → Aug 30
 * All values are UTC date-only (00:00Z) so the server time zone never shifts a day.
 */
export function toDateOnlyUtc(value: Date | string): Date {
  if (typeof value === "string") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid date-only value: ${value}`);
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function isoDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Organisation time zone for "today" (date-only semantics). Override with ITDMS_ORG_TIMEZONE. */
export function organisationTimeZone(env: NodeJS.ProcessEnv = process.env): string {
  return env.ITDMS_ORG_TIMEZONE?.trim() || "Asia/Karachi";
}

/** Today's calendar date in the organisation's time zone, as a UTC date-only value. */
export function todayInTimeZone(timeZone: string = organisationTimeZone(), now: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    return toDateOnlyUtc(parts);
  } catch {
    return toDateOnlyUtc(now);
  }
}

function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function addCalendarMonthsClamped(anchor: Date, months: number): Date {
  const a = toDateOnlyUtc(anchor);
  const totalMonths = a.getUTCMonth() + months;
  const year = a.getUTCFullYear() + Math.floor(totalMonths / 12);
  const monthIndex = ((totalMonths % 12) + 12) % 12;
  const day = Math.min(a.getUTCDate(), daysInMonthUtc(year, monthIndex));
  return new Date(Date.UTC(year, monthIndex, day));
}

/** Due date of period `periodIndex` (0 = the anchor itself). */
export function scheduleDueDate(anchor: Date, intervalMonths: number, periodIndex: number): Date {
  return addCalendarMonthsClamped(anchor, intervalMonths * periodIndex);
}

/** Whole days from `asOf` to `due` (negative when overdue). */
export function daysUntil(asOf: Date, due: Date): number {
  return Math.round((toDateOnlyUtc(due).getTime() - toDateOnlyUtc(asOf).getTime()) / 86_400_000);
}

export type DueState = "OVERDUE" | "DUE_SOON" | "SCHEDULED" | "INACTIVE";

export function scheduleDueState(input: {
  status: string;
  nextDueDate: Date;
  reminderLeadDays: number;
  asOf?: Date;
}): DueState {
  if (input.status !== "ACTIVE") return "INACTIVE";
  const d = daysUntil(input.asOf ?? new Date(), input.nextDueDate);
  if (d < 0) return "OVERDUE";
  if (d <= input.reminderLeadDays) return "DUE_SOON";
  return "SCHEDULED";
}
