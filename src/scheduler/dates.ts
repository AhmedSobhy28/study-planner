/**
 * Date helpers for the planner.
 *
 * Plans are built on calendar days, not instants, so everything here works on
 * a `YYYY-MM-DD` key and does its arithmetic in UTC. That keeps a plan for
 * "2026-12-07" the same day no matter which timezone the server runs in.
 */

export type DateKey = string;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Format a Date as a `YYYY-MM-DD` key, using its UTC calendar day. */
export function toDateKey(date: Date): DateKey {
  return date.toISOString().slice(0, 10);
}

/** Parse a `YYYY-MM-DD` key into a UTC midnight Date. Throws on malformed input. */
export function fromDateKey(key: DateKey): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new Error(`Invalid date key: ${key}`);
  }
  const parsed = new Date(`${key}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || toDateKey(parsed) !== key) {
    throw new Error(`Invalid date key: ${key}`);
  }
  return parsed;
}

export function isDateKey(value: string): boolean {
  try {
    fromDateKey(value);
    return true;
  } catch {
    return false;
  }
}

/** Shift a key by whole days (negative shifts back). */
export function addDays(key: DateKey, days: number): DateKey {
  const date = fromDateKey(key);
  return toDateKey(new Date(date.getTime() + days * DAY_MS));
}

/**
 * Whole days from `from` to `to`: 0 for the same day, positive when `to` is
 * later. Negative means `to` is in the past, which the scorer reads as overdue.
 */
export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((fromDateKey(to).getTime() - fromDateKey(from).getTime()) / DAY_MS);
}

/** Every key from `start` for `count` days. */
export function dateRange(start: DateKey, count: number): DateKey[] {
  const keys: DateKey[] = [];
  for (let i = 0; i < count; i += 1) {
    keys.push(addDays(start, i));
  }
  return keys;
}
