/**
 * Where a task can go on one day.
 *
 * Pure: give it the blocks already booked on that day and a number of minutes,
 * and it returns the sittings to create, or null when the minutes do not fit.
 * The same rules the planner uses apply here: sessions of at most
 * `maxSessionMinutes`, a gap between sittings, nothing before the day starts,
 * nothing past the day's capacity, and no leftovers smaller than
 * `minSessionMinutes`.
 */
import { DEFAULT_PLAN_OPTIONS } from './planner';

export interface DayBlock {
  startMinute: number;
  durationMinutes: number;
}

export interface PlacementOptions {
  dayStartMinute: number;
  dailyMinutes: number;
  gapMinutes: number;
  maxSessionMinutes: number;
  minSessionMinutes: number;
}

export const DEFAULT_PLACEMENT_OPTIONS: PlacementOptions = {
  dayStartMinute: DEFAULT_PLAN_OPTIONS.dayStartMinute,
  dailyMinutes: DEFAULT_PLAN_OPTIONS.dailyMinutes,
  gapMinutes: DEFAULT_PLAN_OPTIONS.gapMinutes,
  maxSessionMinutes: DEFAULT_PLAN_OPTIONS.maxSessionMinutes,
  minSessionMinutes: DEFAULT_PLAN_OPTIONS.minSessionMinutes,
};

/** Free windows on a day, in order, after removing the booked blocks. */
export function freeWindows(blocks: DayBlock[], options: PlacementOptions = DEFAULT_PLACEMENT_OPTIONS): DayBlock[] {
  const dayEnd = options.dayStartMinute + options.dailyMinutes;
  const busy = blocks
    .filter((block) => block.durationMinutes > 0)
    .map((block) => ({
      start: Math.max(options.dayStartMinute, block.startMinute),
      end: Math.min(dayEnd, block.startMinute + block.durationMinutes),
    }))
    .filter((block) => block.end > block.start)
    .sort((a, b) => a.start - b.start);

  const windows: DayBlock[] = [];
  let cursor = options.dayStartMinute;
  for (const block of busy) {
    if (block.start - cursor >= options.minSessionMinutes) {
      windows.push({ startMinute: cursor, durationMinutes: block.start - cursor });
    }
    cursor = Math.max(cursor, block.end + options.gapMinutes);
  }
  if (dayEnd - cursor >= options.minSessionMinutes) {
    windows.push({ startMinute: cursor, durationMinutes: dayEnd - cursor });
  }
  return windows;
}

/**
 * Place `minutes` of work into a day. Returns the sittings, earliest first, or
 * null when the day cannot hold all of it, so the caller can say no instead of
 * overbooking.
 */
export function findPlacements(
  blocks: DayBlock[],
  minutes: number,
  options: PlacementOptions = DEFAULT_PLACEMENT_OPTIONS,
): DayBlock[] | null {
  if (minutes <= 0) {
    return [];
  }
  const placed: DayBlock[] = [];
  let remaining = minutes;
  for (const window of freeWindows(blocks, options)) {
    let cursor = window.startMinute;
    let free = window.durationMinutes;
    while (remaining > 0 && free >= options.minSessionMinutes) {
      const take = Math.min(options.maxSessionMinutes, free, remaining);
      if (take < options.minSessionMinutes) {
        break;
      }
      placed.push({ startMinute: cursor, durationMinutes: take });
      remaining -= take;
      cursor += take + options.gapMinutes;
      free -= take + options.gapMinutes;
    }
    if (remaining === 0) {
      return placed;
    }
  }
  return null;
}
