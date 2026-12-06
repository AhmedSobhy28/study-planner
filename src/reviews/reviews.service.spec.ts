import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from './reviews.service';

function build(task: Record<string, unknown> | null) {
  const prisma = {
    task: {
      findFirst: jest.fn().mockResolvedValue(task),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'task-1', ...data }),
      ),
    },
    review: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'rev-1', ...data }),
      ),
    },
    $transaction: jest.fn().mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { service: new ReviewsService(prisma as unknown as PrismaService), prisma };
}

const freshTask = { id: 'task-1', userId: 'user-1', easeFactor: 2.5, intervalDays: 0, repetitions: 0 };

describe('ReviewsService', () => {
  it('applies a first pass: one day out, ease unchanged at grade 4', async () => {
    const { service, prisma } = build(freshTask);
    const outcome = await service.grade('user-1', 'task-1', 4);
    expect(outcome.schedule).toMatchObject({
      intervalDays: 1,
      repetitions: 1,
      easeFactor: 2.5,
      lapsed: false,
    });
    const written = prisma.task.update.mock.calls[0][0].data as Record<string, unknown>;
    expect(written).toMatchObject({ intervalDays: 1, repetitions: 1, easeFactor: 2.5 });
    expect(written.dueAt).toBeInstanceOf(Date);
  });

  it('records the before and after state on the review row', async () => {
    const { service, prisma } = build({ ...freshTask, intervalDays: 6, repetitions: 2 });
    await service.grade('user-1', 'task-1', 5);
    const data = prisma.review.create.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toMatchObject({
      taskId: 'task-1',
      grade: 5,
      easeFactorBefore: 2.5,
      intervalBefore: 6,
      repetitionsAfter: 3,
    });
    expect(data.easeFactorAfter as number).toBeGreaterThan(2.5);
  });

  it('resets a lapsed task to one day with no repetitions', async () => {
    const { service } = build({ ...freshTask, intervalDays: 20, repetitions: 4 });
    const outcome = await service.grade('user-1', 'task-1', 1);
    expect(outcome.schedule).toMatchObject({ intervalDays: 1, repetitions: 0, lapsed: true });
    expect(outcome.schedule.easeFactor).toBeLessThan(2.5);
  });

  it('will not grade another user task', async () => {
    const { service, prisma } = build(null);
    await expect(service.grade('user-2', 'task-1', 4)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.review.create).not.toHaveBeenCalled();
  });
});
