import { startOfWeek, endOfWeek, addDays, addWeeks } from "date-fns";

// Weekly report window: Sunday through Saturday, containing `date`.
export function weekRange(date: Date): { start: Date; end: Date } {
  const start = startOfWeek(date, { weekStartsOn: 0 });
  const end = endOfWeek(date, { weekStartsOn: 0 });
  return { start, end };
}

// Biweekly pay period anchored to PAY_PERIOD_ANCHOR (the first day of a known
// period start, a Sunday). Set this once to match your actual Paychex
// calendar, then every period is computed from it — no drift.
const PAY_PERIOD_ANCHOR = new Date(
  Number(process.env.PAY_PERIOD_ANCHOR_YEAR ?? 2026),
  Number(process.env.PAY_PERIOD_ANCHOR_MONTH ?? 1) - 1,
  Number(process.env.PAY_PERIOD_ANCHOR_DAY ?? 4) // default: a Sunday
);

export function payPeriodRange(date: Date): { start: Date; end: Date } {
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysSinceAnchor = Math.floor((date.getTime() - PAY_PERIOD_ANCHOR.getTime()) / msPerDay);
  const periodsSinceAnchor = Math.floor(daysSinceAnchor / 14);
  const start = addDays(PAY_PERIOD_ANCHOR, periodsSinceAnchor * 14);
  const end = addDays(start, 13);
  return { start, end };
}

export function shiftWeek(date: Date, delta: number): Date {
  return addWeeks(date, delta);
}

export function shiftPayPeriod(date: Date, delta: number): Date {
  return addDays(date, delta * 14);
}
