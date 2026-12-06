/**
 * Task scoring: how much a task deserves the next free study slot.
 *
 * The score is a product of three independent weights, so each one can be
 * reasoned about and tested on its own:
 *
 *   score = priorityWeight × deadlineWeight × difficultyWeight × dueBoost
 *
 * - priorityWeight: the user's own ranking, 1 (low) to 5 (high). Centred on 3,
 *   so a normal task scores 1.0 and each step is worth 15%.
 * - deadlineWeight: urgency. An overdue task scores highest, today's deadline
 *   next, and the weight decays toward 1.0 as the deadline gets further away.
 *   A task with no deadline sits at a flat 0.8 so it never outranks dated work.
 * - difficultyWeight: hard work needs more of the week's capacity than easy
 *   work, so it is nudged up: easy 0.9, medium 1.0, hard 1.15.
 * - dueBoost: a task whose spaced-repetition due date has arrived (or passed)
 *   is multiplied by 1.3, because forgetting it costs more than delaying new
 *   material.
 *
 * Everything is pure and takes date keys, so the score for a given day is
 * reproducible and does not depend on the clock.
 */

import { DateKey, daysBetween } from './dates';

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface ScorableTask {
  id: string;
  priority: number;
  difficulty: Difficulty;
  deadline: DateKey | null;
  dueAt: DateKey | null;
}

export const MIN_PRIORITY = 1;
export const MAX_PRIORITY = 5;

export const DIFFICULTY_WEIGHT: Record<Difficulty, number> = {
  EASY: 0.9,
  MEDIUM: 1,
  HARD: 1.15,
};

export const NO_DEADLINE_WEIGHT = 0.8;
export const OVERDUE_WEIGHT = 3;
export const DUE_TODAY_WEIGHT = 2.2;
export const DUE_BOOST = 1.3;
/** Deadline weight reaches this floor once a deadline is far in the future. */
/** The deadline weight never drops below this, so a deadline is never a penalty. */
export const DISTANT_DEADLINE_FLOOR = 1;

export function clampPriority(priority: number): number {
  return Math.min(MAX_PRIORITY, Math.max(MIN_PRIORITY, Math.round(priority)));
}

export function priorityWeight(priority: number): number {
  return 1 + (clampPriority(priority) - 3) * 0.15;
}

/**
 * Urgency from the deadline, on `today`.
 *
 * Overdue work gets the highest weight (3), work due today next (2.2), then the
 * weight falls as `max(1, 2 / (1 + daysLeft) + 1)`, so a deadline a week out
 * scores about 1.25 and one months out barely above 1. That curve is deliberate: it separates "due in 1
 * day" (2.0) from "due in 5 days" (1.33) without letting a deadline six weeks
 * away dominate.
 */
export function deadlineWeight(deadline: DateKey | null, today: DateKey): number {
  if (!deadline) {
    return NO_DEADLINE_WEIGHT;
  }
  const daysLeft = daysBetween(today, deadline);
  if (daysLeft < 0) {
    return OVERDUE_WEIGHT;
  }
  if (daysLeft === 0) {
    return DUE_TODAY_WEIGHT;
  }
  return Math.max(DISTANT_DEADLINE_FLOOR, 2 / (1 + daysLeft) + 1);
}

export function isReviewDue(task: ScorableTask, today: DateKey): boolean {
  return task.dueAt !== null && daysBetween(today, task.dueAt) <= 0;
}

export interface ScoreBreakdown {
  total: number;
  priority: number;
  deadline: number;
  difficulty: number;
  dueBoost: number;
}

export function scoreTask(task: ScorableTask, today: DateKey): number {
  return breakdownScore(task, today).total;
}

export function breakdownScore(task: ScorableTask, today: DateKey): ScoreBreakdown {
  const priority = priorityWeight(task.priority);
  const deadline = deadlineWeight(task.deadline, today);
  const difficulty = DIFFICULTY_WEIGHT[task.difficulty] ?? 1;
  const dueBoost = isReviewDue(task, today) ? DUE_BOOST : 1;
  const total = round2(priority * deadline * difficulty * dueBoost);
  return { total, priority, deadline, difficulty, dueBoost };
}

/**
 * Total order used by the planner: score first, then the nearer deadline, then
 * the older due date, then id so the output is stable across runs.
 */
export function compareTasks(a: ScorableTask, b: ScorableTask, today: DateKey): number {
  const diff = scoreTask(b, today) - scoreTask(a, today);
  if (Math.abs(diff) > 1e-9) {
    return diff;
  }
  if (a.deadline !== b.deadline) {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return a.deadline < b.deadline ? -1 : 1;
  }
  if (a.dueAt !== b.dueAt) {
    if (!a.dueAt) return 1;
    if (!b.dueAt) return -1;
    return a.dueAt < b.dueAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
