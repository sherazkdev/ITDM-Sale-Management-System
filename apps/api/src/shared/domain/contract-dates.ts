import { isoDateOnly, toDateOnlyUtc, todayInTimeZone } from "./calendar-months.js";

export function contractTiming(startDate: Date, expiryDate: Date, today = todayInTimeZone()) {
  const day = (date: Date) => toDateOnlyUtc(isoDateOnly(date)).getTime() / 86_400_000;
  const expiryDay = day(expiryDate);
  const remaining = expiryDay - day(today);
  return {
    durationDays: expiryDay - day(startDate),
    remainingDays: Math.max(0, remaining),
    expired: remaining < 0,
  };
}
