import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SessionOutcome, StudySession } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewOutcome, ReviewsService } from '../reviews/reviews.service';

export interface GradeSessionOutcome {
  session: StudySession;
  review: ReviewOutcome;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviews: ReviewsService,
  ) {}

  /** Start a sitting. One open session per task at a time. */
  async start(userId: string, taskId: string, plannedMinutes?: number): Promise<StudySession> {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, userId }, select: { id: true } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const open = await this.prisma.studySession.findFirst({
      where: { userId, taskId, endedAt: null },
      select: { id: true },
    });
    if (open) {
      throw new BadRequestException('That task already has a session running');
    }
    return this.prisma.studySession.create({
      data: { userId, taskId, plannedMinutes: plannedMinutes ?? null, startedAt: new Date() },
    });
  }

  /** Close a sitting with the minutes it really took and how it ended. */
  async end(userId: string, id: string, actualMinutes: number, outcome?: SessionOutcome): Promise<StudySession> {
    const session = await this.getOwned(userId, id);
    if (session.endedAt) {
      throw new BadRequestException('That session already ended');
    }
    return this.prisma.studySession.update({
      where: { id: session.id },
      data: {
        endedAt: new Date(),
        actualMinutes,
        outcome: outcome ?? this.inferOutcome(actualMinutes, session.plannedMinutes),
      },
    });
  }

  /**
   * Grade a finished session 0-5. The grade goes through the same SM-2 path as
   * `POST /tasks/:id/reviews`, so the task's next due date and the review
   * history both move, and the session keeps the review id that did it.
   */
  async grade(userId: string, id: string, grade: number): Promise<GradeSessionOutcome> {
    const session = await this.getOwned(userId, id);
    if (!session.endedAt) {
      throw new BadRequestException('End the session before grading it');
    }
    if (session.grade !== null) {
      throw new BadRequestException('That session is already graded');
    }
    const review = await this.reviews.grade(userId, session.taskId, grade);
    const updated = await this.prisma.studySession.update({
      where: { id: session.id },
      data: { grade, reviewId: review.review.id },
    });
    return { session: updated, review };
  }

  /** Recent sessions, newest first, for the day view and the insights endpoint. */
  list(userId: string, limit = 20): Promise<StudySession[]> {
    return this.prisma.studySession.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    });
  }

  /** Sessions whose start falls inside a UTC day range, oldest first. */
  inRange(userId: string, from: Date, to: Date): Promise<StudySession[]> {
    return this.prisma.studySession.findMany({
      where: { userId, startedAt: { gte: from, lte: to } },
      orderBy: { startedAt: 'asc' },
    });
  }

  private inferOutcome(actualMinutes: number, plannedMinutes: number | null): SessionOutcome {
    if (actualMinutes <= 0) {
      return SessionOutcome.SKIPPED;
    }
    if (plannedMinutes !== null && actualMinutes >= plannedMinutes) {
      return SessionOutcome.DONE;
    }
    return plannedMinutes === null ? SessionOutcome.DONE : SessionOutcome.PARTIAL;
  }

  private async getOwned(userId: string, id: string): Promise<StudySession> {
    const session = await this.prisma.studySession.findFirst({ where: { id, userId } });
    if (!session) {
      throw new NotFoundException('Session not found');
    }
    return session;
  }
}
