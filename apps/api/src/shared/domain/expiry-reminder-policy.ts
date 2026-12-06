/** Client-approved expiry reminder milestones (Prompt #25 / D14 superseded). */
export const EXPIRY_REMINDER_DAYS_BEFORE = [60, 30, 15, 7, 5, 4, 3, 2, 1, 0] as const;

export const EXPIRY_REMINDER_MAX_LEAD_DAYS = Math.max(...EXPIRY_REMINDER_DAYS_BEFORE);

export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function dateOnlyIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `asOf` (inclusive) until `expiry` (exclusive of past). */
export function daysUntilExpiryDateOnly(asOf: Date, expiry: Date): number {
  const a = startOfUtcDay(asOf).getTime();
  const b = startOfUtcDay(expiry).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function isExpiryReminderMilestone(daysUntil: number): boolean {
  return (EXPIRY_REMINDER_DAYS_BEFORE as readonly number[]).includes(daysUntil);
}

/**
 * Returns the exact milestone when `daysUntil` matches one, or the most recent
 * missed milestone (smallest milestone > daysUntil) for any overdue or in-window item
 * so missed reminders never silently disappear regardless of offline duration.
 */
export function resolveDueExpiryMilestone(daysUntil: number): number | null {
  if (daysUntil > EXPIRY_REMINDER_MAX_LEAD_DAYS) {
    return null;
  }
  if (isExpiryReminderMilestone(daysUntil)) {
    return daysUntil;
  }
  for (let i = EXPIRY_REMINDER_DAYS_BEFORE.length - 1; i >= 0; i--) {
    const m = EXPIRY_REMINDER_DAYS_BEFORE[i];
    if (m !== undefined && m > daysUntil) {
      return m;
    }
  }
  return null;
}
