import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DateKey, addDays, dateRange, toDateKey } from '../scheduler/dates';
import {
  DEFAULT_PLAN_OPTIONS,
  OccupiedBlock,
  Plan,
  PlannableTask,
  buildPlan,
} from '../scheduler/planner';
import { findPlacements } from '../scheduler/placement';
import { Difficulty, scoreTask } from '../scheduler/scoring';

export interface PlanResult extends Plan {
  /** Tasks that could not be placed in the window, with why. */
  overcommitted: boolean;
}

export interface DeferResult {
  plan: PlanResult;
  moved: { taskId: string; title: string; minutes: number; date: DateKey; sittings: number };
}

@Injectable()
export class PlanService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Build the plan for a window without writing anything.
   *
   * Slots already stored for those days are treated as booked time, so a plan
   * the user has already acted on is respected rather than rearranged. Time
   * already planned for a task is subtracted from its estimate, which is what
   * stops a 3-hour task being replanned from scratch every morning.
   */
  async getPlan(userId: string, from?: string, days = 7, ignoreStored = false): Promise<PlanResult> {
    const startDate = from ?? toDateKey(new Date());
    const window = dateRange(startDate, days);
    const endDate = window[window.length - 1];

    const tasks = await this.prisma.task.findMany({
      where: { userId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });

    // A regeneration replaces the window, so it plans from scratch. Any other
    // call treats what is already booked as taken.
    const stored = ignoreStored
      ? []
      : await this.prisma.studySlot.findMany({
          where: { userId, date: { gte: new Date(`${startDate}T00:00:00.000Z`), lte: new Date(`${endDate}T00:00:00.000Z`) } },
        });

    const plannedMinutes = new Map<string, number>();
    for (const slot of stored) {
      plannedMinutes.set(slot.taskId, (plannedMinutes.get(slot.taskId) ?? 0) + slot.durationMinutes);
    }

    const plannable: PlannableTask[] = tasks.map((task) => ({
      id: task.id,
      title: task.title,
      priority: task.priority,
      difficulty: task.difficulty as Difficulty,
      deadline: task.deadline ? toDateKey(task.deadline) : null,
      dueAt: task.dueAt ? toDateKey(task.dueAt) : null,
      estimatedMinutes: task.estimatedMinutes,
      plannedMinutes: plannedMinutes.get(task.id) ?? 0,
    }));

    const occupied: OccupiedBlock[] = stored.map((slot) => ({
      date: toDateKey(slot.date),
      startMinute: slot.startMinute,
      durationMinutes: slot.durationMinutes,
    }));

    const plan = buildPlan(plannable, occupied, { ...DEFAULT_PLAN_OPTIONS, startDate, days });
    return { ...plan, overcommitted: plan.deferred.length > 0 };
  }

  /**
   * The plan as it is stored: the slots the user has committed to, plus the
   * tasks that did not fit. `/plan` answers "what still needs placing"; this
   * answers "what is on my calendar", which is what a day or week view shows.
   * Scores are recomputed from the task so a stored slot keeps its meaning.
   */
  async storedPlan(userId: string, from?: string, days = 7): Promise<PlanResult> {
    const startDate = from ?? toDateKey(new Date());
    const base = await this.getPlan(userId, startDate, days);
    const window = dateRange(startDate, days);
    const endDate = window[window.length - 1];

    const rows = await this.prisma.studySlot.findMany({
      where: {
        userId,
        date: { gte: new Date(`${startDate}T00:00:00.000Z`), lte: new Date(`${endDate}T00:00:00.000Z`) },
      },
      include: { task: { select: { id: true, title: true, priority: true, difficulty: true, deadline: true, dueAt: true } } },
      orderBy: [{ date: 'asc' }, { startMinute: 'asc' }],
    });

    const slots = rows.map((row) => ({
      date: toDateKey(row.date),
      startMinute: row.startMinute,
      durationMinutes: row.durationMinutes,
      taskId: row.taskId,
      title: row.task.title,
      score: scoreTask(
        {
          id: row.task.id,
          priority: row.task.priority,
          difficulty: row.task.difficulty as Difficulty,
          deadline: row.task.deadline ? toDateKey(row.task.deadline) : null,
          dueAt: row.task.dueAt ? toDateKey(row.task.dueAt) : null,
        },
        startDate,
      ),
    }));

    return {
      ...base,
      slots,
      scheduledMinutes: slots.reduce((sum, slot) => sum + slot.durationMinutes, 0),
    };
  }

  /** Today's slots only, which is what the demo page shows. */
  async getToday(userId: string): Promise<PlanResult> {
    return this.getPlan(userId, toDateKey(new Date()), 1);
  }

  /**
   * Move one task's sittings onto today or tomorrow.
   *
   * This is the action behind the deferral note: the stored plan is the source
   * of truth, so the task's future sittings are removed and re-placed into the
   * target day with the same rules the planner uses. If the target day cannot
   * hold the work, nothing is written and the caller gets a 409 with the
   * minutes that did not fit, instead of a quietly overbooked day.
   */
  async defer(userId: string, taskId: string, action: 'today' | 'tomorrow'): Promise<DeferResult> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, userId },
      select: { id: true, title: true, estimatedMinutes: true, status: true },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // The stored plan is what the move edits, so make sure it exists first.
    await this.generate(userId);
    const today = toDateKey(new Date());
    const target = action === 'today' ? today : addDays(today, 1);

    const stored = await this.prisma.studySlot.findMany({ where: { userId } });
    const moving = stored.filter((slot) => slot.taskId === taskId && toDateKey(slot.date) >= today);
    const minutes = moving.length
      ? moving.reduce((sum, slot) => sum + slot.durationMinutes, 0)
      : task.estimatedMinutes;

    const blocks = stored
      .filter((slot) => toDateKey(slot.date) === target && slot.taskId !== taskId)
      .map((slot) => ({ startMinute: slot.startMinute, durationMinutes: slot.durationMinutes }));
    const placements = findPlacements(blocks, minutes);
    if (!placements) {
      throw new ConflictException(
        `${target} has no room for ${minutes} minutes of "${task.title}". Nothing was moved.`,
      );
    }

    await this.prisma.$transaction([
      this.prisma.studySlot.deleteMany({ where: { id: { in: moving.map((slot) => slot.id) } } }),
      this.prisma.studySlot.createMany({
        data: placements.map((placement) => ({
          userId,
          taskId,
          date: new Date(`${target}T00:00:00.000Z`),
          startMinute: placement.startMinute,
          durationMinutes: placement.durationMinutes,
        })),
      }),
    ]);

    return {
      plan: await this.storedPlan(userId, today, 7),
      moved: { taskId, title: task.title, minutes, date: target, sittings: placements.length },
    };
  }

  /**
   * Persist a generated plan. Existing slots in the window are replaced, so
   * pressing "regenerate" twice gives the same schedule instead of stacking.
   */
  async generate(userId: string, from?: string, days = 7): Promise<PlanResult> {
    const plan = await this.getPlan(userId, from, days, true);
    const window = dateRange(plan.startDate, days);
    const endDate = window[window.length - 1];

    await this.prisma.$transaction([
      this.prisma.studySlot.deleteMany({
        where: {
          userId,
          date: { gte: new Date(`${plan.startDate}T00:00:00.000Z`), lte: new Date(`${endDate}T00:00:00.000Z`) },
        },
      }),
      this.prisma.studySlot.createMany({
        data: plan.slots.map((slot) => ({
          userId,
          taskId: slot.taskId,
          date: new Date(`${slot.date}T00:00:00.000Z`),
          startMinute: slot.startMinute,
          durationMinutes: slot.durationMinutes,
        })),
      }),
    ]);

    return plan;
  }
}

export type { DateKey };
export { addDays };
