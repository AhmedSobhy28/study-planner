/**
 * The planner turns a set of open tasks into dated study slots.
 *
 * It is pure: give it tasks, the blocks already on the calendar, and a few
 * limits, and it returns slots. No database, no clock, so a plan for a given
 * input is always the same and can be tested directly.
 *
 * Rules, in order:
 * 1. Rank tasks with `compareTasks` (score, then nearer deadline, then id).
 * 2. Work through the ranking and place each task's remaining minutes in
 *    sessions of at most `maxSessionMinutes`, on the earliest day that still
 *    has room, starting at `dayStartMinute`, never overlapping a block that is
 *    already booked, and never exceeding `dailyMinutes` of study per day.
 * 3. Deferral rule: a task scoring below `deferralThreshold` is held back until
 *    every task above the threshold has taken its capacity, and then it may use
 *    at most `lowPriorityShare` of the window's remaining minutes. Work that
 *    still does not fit is returned in `deferred` with the reason, instead of
 *    being crammed into a day that is already full.
 */

import { DateKey, dateRange, daysBetween } from './dates';
import { ScorableTask, compareTasks, scoreTask } from './scoring';

export interface PlannableTask extends ScorableTask {
  title: string;
  estimatedMinutes: number;
  /** Minutes already planned for this task elsewhere (e.g. earlier days). */
  plannedMinutes?: number;
}

export interface OccupiedBlock {
  date: DateKey;
  startMinute: number;
  durationMinutes: number;
}

export interface PlanOptions {
  startDate: DateKey;
  days: number;
  dailyMinutes: number;
  maxSessionMinutes: number;
  minSessionMinutes: number;
  gapMinutes: number;
  dayStartMinute: number;
  deferralThreshold: number;
  lowPriorityShare: number;
}

export const DEFAULT_PLAN_OPTIONS: Omit<PlanOptions, 'startDate' | 'days'> = {
  dailyMinutes: 150,
  maxSessionMinutes: 50,
  minSessionMinutes: 15,
  gapMinutes: 10,
  dayStartMinute: 9 * 60,
  deferralThreshold: 1.5,
  lowPriorityShare: 0.5,
};

export type DeferralReason = 'NO_CAPACITY' | 'LOW_PRIORITY_CAP';

export interface PlannedSlot {
  date: DateKey;
  startMinute: number;
  durationMinutes: number;
  taskId: string;
  title: string;
  score: number;
}

export interface DeferredTask {
  taskId: string;
  title: string;
  reason: DeferralReason;
  score: number;
  remainingMinutes: number;
  /** True when the task scored below the deferral threshold. */
  lowPriority: boolean;
}

export interface Plan {
  startDate: DateKey;
  endDate: DateKey;
  days: DateKey[];
  slots: PlannedSlot[];
  deferred: DeferredTask[];
  scheduledMinutes: number;
  capacityMinutes: number;
}

interface DayState {
  date: DateKey;
  usedMinutes: number;
  blocks: { startMinute: number; durationMinutes: number }[];
}

export function buildPlan(
  tasks: PlannableTask[],
  occupied: OccupiedBlock[],
  options: PlanOptions,
): Plan {
  validate(options);

  const days = dateRange(options.startDate, options.days);
  const dayEndMinute = options.dayStartMinute + options.dailyMinutes;
  const state = new Map<DateKey, DayState>(
    days.map((date) => [date, { date, usedMinutes: 0, blocks: [] }]),
  );

  for (const block of occupied) {
    const day = state.get(block.date);
    if (!day) continue;
    day.blocks.push({ startMinute: block.startMinute, durationMinutes: block.durationMinutes });
    day.usedMinutes += block.durationMinutes;
  }

  const ranked = [...tasks].sort((a, b) => compareTasks(a, b, options.startDate));
  const remaining = new Map<string, number>(
    ranked.map((task) => [
      task.id,
      Math.max(0, task.estimatedMinutes - Math.max(0, task.plannedMinutes ?? 0)),
    ]),
  );

  const slots: PlannedSlot[] = [];
  const deferred: DeferredTask[] = [];

  const place = (task: PlannableTask, budget: { minutes: number }): boolean => {
    let left = remaining.get(task.id) ?? 0;
    if (left <= 0) return true;

    for (const day of days) {
      while (left > 0 && budget.minutes > 0) {
        const dayState = state.get(day);
        if (!dayState) break;
        const wanted = Math.min(left, options.maxSessionMinutes, budget.minutes);
        const found = findSession(dayState, wanted, options, dayEndMinute);
        if (!found) break;

        slots.push({
          date: day,
          startMinute: found.startMinute,
          durationMinutes: found.durationMinutes,
          taskId: task.id,
          title: task.title,
          score: scoreTask(task, options.startDate),
        });
        dayState.blocks.push(found);
        dayState.usedMinutes += found.durationMinutes;
        left -= found.durationMinutes;
        budget.minutes -= found.durationMinutes;
      }
      if (left <= 0 || budget.minutes <= 0) break;
    }

    remaining.set(task.id, left);
    if (left > 0) {
      deferred.push({
        taskId: task.id,
        title: task.title,
        reason: 'NO_CAPACITY',
        score: scoreTask(task, options.startDate),
        remainingMinutes: left,
        lowPriority: scoreTask(task, options.startDate) < options.deferralThreshold,
      });
      return false;
    }
    return true;
  };

  const highPriority = ranked.filter(
    (task) => scoreTask(task, options.startDate) >= options.deferralThreshold,
  );
  const lowPriority = ranked.filter(
    (task) => scoreTask(task, options.startDate) < options.deferralThreshold,
  );

  const highBudget = { minutes: Infinity };
  for (const task of highPriority) {
    place(task, highBudget);
  }

  const freeMinutes = days.reduce((total, date) => {
    const day = state.get(date);
    return total + Math.max(0, options.dailyMinutes - (day?.usedMinutes ?? 0));
  }, 0);
  const lowBudget = { minutes: Math.floor(freeMinutes * options.lowPriorityShare) };
  for (const task of lowPriority) {
    const before = remaining.get(task.id) ?? 0;
    if (before <= 0) continue;
    const placed = place(task, lowBudget);
    if (!placed && (remaining.get(task.id) ?? 0) === before && before > 0) {
      // Nothing could be placed: say the cap, not a missing slot, is why.
      const entry = deferred.find((d) => d.taskId === task.id);
      if (entry) entry.reason = 'LOW_PRIORITY_CAP';
    }
  }

  slots.sort((a, b) => (a.date === b.date ? a.startMinute - b.startMinute : a.date < b.date ? -1 : 1));

  const scheduledMinutes = slots.reduce((total, slot) => total + slot.durationMinutes, 0);
  return {
    startDate: options.startDate,
    endDate: days[days.length - 1],
    days,
    slots,
    deferred,
    scheduledMinutes,
    capacityMinutes: days.length * options.dailyMinutes,
  };
}

/** The slots that belong to one day, in time order. */
export function slotsForDate(plan: Plan, date: DateKey): PlannedSlot[] {
  return plan.slots.filter((slot) => slot.date === date);
}

/** Days between two keys, re-exported so callers do not need the dates module. */
export { daysBetween };

function findSession(
  day: DayState,
  wanted: number,
  options: PlanOptions,
  dayEndMinute: number,
): { startMinute: number; durationMinutes: number } | null {
  if (day.usedMinutes + Math.min(wanted, options.minSessionMinutes) > options.dailyMinutes) {
    return null;
  }
  const floor = Math.min(options.minSessionMinutes, wanted);
  for (let duration = Math.max(floor, Math.min(wanted, options.maxSessionMinutes)); duration >= floor; duration -= 1) {
    const startMinute = earliestStart(day.blocks, duration, options, dayEndMinute);
    if (startMinute !== null) {
      return { startMinute, durationMinutes: duration };
    }
  }
  return null;
}

function earliestStart(
  blocks: { startMinute: number; durationMinutes: number }[],
  duration: number,
  options: PlanOptions,
  dayEndMinute: number,
): number | null {
  const sorted = [...blocks].sort((a, b) => a.startMinute - b.startMinute);
  let cursor = options.dayStartMinute;
  for (const block of sorted) {
    if (cursor + duration <= block.startMinute) {
      return cursor + duration <= dayEndMinute ? cursor : null;
    }
    cursor = Math.max(cursor, block.startMinute + block.durationMinutes + options.gapMinutes);
  }
  return cursor + duration <= dayEndMinute ? cursor : null;
}

function validate(options: PlanOptions): void {
  if (!Number.isInteger(options.days) || options.days < 1) {
    throw new Error('days must be a positive integer');
  }
  if (options.dailyMinutes < options.minSessionMinutes) {
    throw new Error('dailyMinutes must be at least minSessionMinutes');
  }
  if (options.maxSessionMinutes < options.minSessionMinutes) {
    throw new Error('maxSessionMinutes must be at least minSessionMinutes');
  }
  if (options.minSessionMinutes < 1) {
    throw new Error('minSessionMinutes must be positive');
  }
  if (options.gapMinutes < 0) {
    throw new Error('gapMinutes cannot be negative');
  }
}
