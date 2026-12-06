/**
 * SM-2 spaced repetition, as SuperMemo 2 defines it.
 *
 * The engine is deliberately pure: it takes the state it needs and returns a
 * new state, so it can be tested without a database and reused by the planner.
 */

export const MIN_EASE_FACTOR = 1.3;
export const DEFAULT_EASE_FACTOR = 2.5;

/** Review grade, 0 (total blackout) to 5 (perfect recall). Below 3 is a lapse. */
export type ReviewGrade = 0 | 1 | 2 | 3 | 4 | 5;

export const PASSING_GRADE = 3;

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2Result extends Sm2State {
  /** True when the grade was below 3: the task is scheduled again from the start. */
  lapsed: boolean;
}

/** SM-2's ease update. A grade of 4 keeps the factor as it is. */
export function nextEaseFactor(easeFactor: number, grade: ReviewGrade): number {
  const delta = 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02);
  const updated = easeFactor + delta;
  return Math.max(MIN_EASE_FACTOR, Math.round(updated * 100) / 100);
}

/**
 * Apply one review.
 *
 * Passing grades grow the interval: 1 day after the first pass, 6 days after
 * the second, then the previous interval times the ease factor. A lapse puts
 * the task back to one day and resets the repetition count, which is what makes
 * a forgotten task come back tomorrow instead of in three weeks.
 */
export function applyReview(state: Sm2State, grade: ReviewGrade): Sm2Result {
  const easeFactor = nextEaseFactor(state.easeFactor, grade);

  if (grade < PASSING_GRADE) {
    return { easeFactor, intervalDays: 1, repetitions: 0, lapsed: true };
  }

  const repetitions = state.repetitions + 1;
  let intervalDays: number;
  if (repetitions === 1) {
    intervalDays = 1;
  } else if (repetitions === 2) {
    intervalDays = 6;
  } else {
    intervalDays = Math.max(1, Math.round(state.intervalDays * easeFactor));
  }

  return { easeFactor, intervalDays, repetitions, lapsed: false };
}

/** The date a task is due again, from the day it was reviewed. */
export function dueDate(from: Date, intervalDays: number): Date {
  const next = new Date(from.getTime());
  next.setUTCDate(next.getUTCDate() + intervalDays);
  return next;
}
