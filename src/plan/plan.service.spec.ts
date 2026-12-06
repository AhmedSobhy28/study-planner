import { PrismaService } from '../prisma/prisma.service';
import { PlanService } from './plan.service';

function build(tasks: unknown[] = [], slots: unknown[] = [], sessions: unknown[] = []) {
  const prisma = {
    task: { findMany: jest.fn().mockResolvedValue(tasks) },
    studySession: { findMany: jest.fn().mockResolvedValue(sessions) },
    studySlot: {
      findMany: jest.fn().mockResolvedValue(slots),
      deleteMany: jest.fn().mockResolvedValue({ count: slots.length }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn().mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { service: new PlanService(prisma as unknown as PrismaService), prisma };
}

const task = {
  id: 'task-1',
  title: 'Chapter 4',
  priority: 5,
  difficulty: 'HARD',
  deadline: new Date('2026-12-08T00:00:00.000Z'),
  dueAt: null,
  estimatedMinutes: 90,
  status: 'ACTIVE',
};

describe('PlanService', () => {
  it('plans active tasks for the requested window', async () => {
    const { service } = build([task]);
    const plan = await service.getPlan('user-1', '2026-12-07', 3);
    expect(plan.days).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    expect(plan.slots.length).toBeGreaterThan(0);
    expect(plan.slots[0]).toMatchObject({ date: '2026-12-07', taskId: 'task-1' });
    expect(plan.capacityMinutes).toBe(3 * 150);
  });

  it('subtracts minutes already scheduled for the same task', async () => {
    const { service } = build(
      [{ ...task, estimatedMinutes: 50 }],
      [
        {
          taskId: 'task-1',
          date: new Date('2026-12-07T00:00:00.000Z'),
          startMinute: 540,
          durationMinutes: 50,
        },
      ],
    );
    const plan = await service.getPlan('user-1', '2026-12-07', 2);
    const extra = plan.slots.filter((s) => !(s.date === '2026-12-07' && s.startMinute === 540));
    expect(extra).toHaveLength(0);
  });

  it('flags a window that cannot hold the work', async () => {
    const { service } = build([{ ...task, estimatedMinutes: 600 }]);
    const plan = await service.getPlan('user-1', '2026-12-07', 1);
    expect(plan.overcommitted).toBe(true);
    expect(plan.deferred[0]).toMatchObject({ taskId: 'task-1', reason: 'NO_CAPACITY' });
  });

  it('replaces stored slots in the window instead of stacking them', async () => {
    const { service, prisma } = build([task]);
    await service.generate('user-1', '2026-12-07', 2);
    expect(prisma.studySlot.deleteMany).toHaveBeenCalled();
    expect(prisma.studySlot.createMany).toHaveBeenCalled();
  });
  it('subtracts the minutes already studied from what is left to plan', async () => {
    const { service } = build(
      [{ ...task, estimatedMinutes: 60 }],
      [],
      [{ taskId: 'task-1', actualMinutes: 40 }],
    );
    const plan = await service.getPlan('user-1', '2026-12-07', 1);
    const planned = plan.slots.reduce((sum, slot) => sum + slot.durationMinutes, 0);
    expect(planned).toBe(20);
  });

  it('treats a task with all its minutes studied as nothing left to plan', async () => {
    const { service } = build(
      [{ ...task, estimatedMinutes: 45 }],
      [],
      [{ taskId: 'task-1', actualMinutes: 45 }],
    );
    const plan = await service.getPlan('user-1', '2026-12-07', 1);
    expect(plan.slots).toEqual([]);
  });

});
