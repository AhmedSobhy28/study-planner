import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SessionOutcome } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import { SessionsService } from './sessions.service';

function build() {
  const prisma = {
    task: { findFirst: jest.fn() },
    studySession: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), findMany: jest.fn() },
  };
  const reviews = { grade: jest.fn() };
  const service = new SessionsService(prisma as unknown as PrismaService, reviews as unknown as ReviewsService);
  return { service, prisma, reviews };
}

describe('SessionsService', () => {
  it('refuses to start a session on a task that is not yours', async () => {
    const { service, prisma } = build();
    prisma.task.findFirst.mockResolvedValue(null);
    await expect(service.start('user-1', 'task-x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a second running session on the same task', async () => {
    const { service, prisma } = build();
    prisma.task.findFirst.mockResolvedValue({ id: 'task-1' });
    prisma.studySession.findFirst.mockResolvedValue({ id: 'session-1' });
    await expect(service.start('user-1', 'task-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('starts a session with the planned minutes', async () => {
    const { service, prisma } = build();
    prisma.task.findFirst.mockResolvedValue({ id: 'task-1' });
    prisma.studySession.findFirst.mockResolvedValue(null);
    prisma.studySession.create.mockResolvedValue({ id: 'session-1' });
    await service.start('user-1', 'task-1', 50);
    expect(prisma.studySession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'user-1', taskId: 'task-1', plannedMinutes: 50 }),
    });
  });

  it('marks a full sitting DONE, a short one PARTIAL and zero SKIPPED', async () => {
    const { service, prisma } = build();
    const session = { id: 'session-1', taskId: 'task-1', endedAt: null, plannedMinutes: 50, grade: null };
    prisma.studySession.findFirst.mockResolvedValue(session);
    prisma.studySession.update.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ ...session, ...data }),
    );

    const done = await service.end('user-1', 'session-1', 55);
    expect(done.outcome).toBe(SessionOutcome.DONE);
    const partial = await service.end('user-1', 'session-1', 20);
    expect(partial.outcome).toBe(SessionOutcome.PARTIAL);
    const skipped = await service.end('user-1', 'session-1', 0);
    expect(skipped.outcome).toBe(SessionOutcome.SKIPPED);
  });

  it('refuses to end a session twice', async () => {
    const { service, prisma } = build();
    prisma.studySession.findFirst.mockResolvedValue({ id: 'session-1', endedAt: new Date() });
    await expect(service.end('user-1', 'session-1', 30)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to grade a session that has not ended', async () => {
    const { service, prisma } = build();
    prisma.studySession.findFirst.mockResolvedValue({ id: 'session-1', taskId: 'task-1', endedAt: null, grade: null });
    await expect(service.grade('user-1', 'session-1', 4)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('grades through the SM-2 path and keeps the review id on the session', async () => {
    const { service, prisma, reviews } = build();
    prisma.studySession.findFirst.mockResolvedValue({ id: 'session-1', taskId: 'task-1', endedAt: new Date(), grade: null });
    reviews.grade.mockResolvedValue({ review: { id: 'review-1' }, schedule: { intervalDays: 6 } });
    prisma.studySession.update.mockResolvedValue({ id: 'session-1', grade: 4, reviewId: 'review-1' });

    const result = await service.grade('user-1', 'session-1', 4);
    expect(reviews.grade).toHaveBeenCalledWith('user-1', 'task-1', 4);
    expect(prisma.studySession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: { grade: 4, reviewId: 'review-1' },
    });
    expect(result.session.reviewId).toBe('review-1');
  });

  it('refuses a second grade on the same session', async () => {
    const { service, prisma } = build();
    prisma.studySession.findFirst.mockResolvedValue({ id: 'session-1', endedAt: new Date(), grade: 3 });
    await expect(service.grade('user-1', 'session-1', 5)).rejects.toBeInstanceOf(BadRequestException);
  });
});
