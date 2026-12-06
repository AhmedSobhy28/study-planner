import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Review, Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { applyReview, dueDate, ReviewGrade, Sm2State } from '../scheduler/sm2';

export interface ReviewOutcome {
  review: Review;
  task: Task;
  /** What the schedule did with this grade, so the client can show it. */
  schedule: { easeFactor: number; intervalDays: number; repetitions: number; lapsed: boolean; dueAt: string };
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Apply one grade to a task: SM-2 updates the ease factor and interval, the
   * new due date is written on the task, and the review row keeps the before
   * and after state so the history can be replayed.
   */
  async grade(userId: string, taskId: string, grade: number): Promise<ReviewOutcome> {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, userId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const state: Sm2State = {
      easeFactor: task.easeFactor,
      intervalDays: task.intervalDays,
      repetitions: task.repetitions,
    };
    const next = applyReview(state, grade as ReviewGrade);
    const reviewedAt = new Date();
    const nextDue = dueDate(reviewedAt, next.intervalDays);

    const [review, updated] = await this.prisma.$transaction([
      this.prisma.review.create({
        data: {
          taskId: task.id,
          userId,
          grade,
          easeFactorBefore: state.easeFactor,
          easeFactorAfter: next.easeFactor,
          intervalBefore: state.intervalDays,
          intervalAfter: next.intervalDays,
          repetitionsAfter: next.repetitions,
          reviewedAt,
        },
      }),
      this.prisma.task.update({
        where: { id: task.id },
        data: {
          easeFactor: next.easeFactor,
          intervalDays: next.intervalDays,
          repetitions: next.repetitions,
          lastReviewedAt: reviewedAt,
          dueAt: nextDue,
        },
      }),
    ]);

    return {
      review,
      task: updated,
      schedule: {
        easeFactor: next.easeFactor,
        intervalDays: next.intervalDays,
        repetitions: next.repetitions,
        lapsed: next.lapsed,
        dueAt: nextDue.toISOString().slice(0, 10),
      },
    };
  }

  /** A task's review history, newest first. */
  async history(userId: string, taskId: string): Promise<Review[]> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, userId },
      select: { id: true },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return this.prisma.review.findMany({ where: { taskId }, orderBy: { reviewedAt: 'desc' } });
  }

  /** Guarded write used by the plan generator when a review comes due. */
  async withTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }
}
