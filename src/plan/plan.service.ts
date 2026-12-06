import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DateKey, addDays, dateRange, toDateKey } from '../scheduler/dates';
import {
  DEFAULT_PLAN_OPTIONS,
  OccupiedBlock,
  Plan,
  PlannableTask,
  buildPlan,
} from '../scheduler/planner';
import { Difficulty } from '../scheduler/scoring';

export interface PlanResult extends Plan {
  /** Tasks that could not be placed in the window, with why. */
  overcommitted: boolean;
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
  async getPlan(userId: string, from?: string, days = 7): Promise<PlanResult> {
    const startDate = from ?? toDateKey(new Date());
    const window = dateRange(startDate, days);
    const endDate = window[window.length - 1];

    const tasks = await this.prisma.task.findMany({
      where: { userId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });

    const stored = await this.prisma.studySlot.findMany({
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

  /** Today's slots only, which is what the demo page shows. */
  async getToday(userId: string): Promise<PlanResult> {
    return this.getPlan(userId, toDateKey(new Date()), 1);
  }

  /**
   * Persist a generated plan. Existing slots in the window are replaced, so
   * pressing "regenerate" twice gives the same schedule instead of stacking.
   */
  async generate(userId: string, from?: string, days = 7): Promise<PlanResult> {
    const plan = await this.getPlan(userId, from, days);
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
