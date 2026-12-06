import { PrismaService } from '../prisma/prisma.service';
import { InsightsService } from './insights.service';

function build() {
  const prisma = {
    studySlot: { findMany: jest.fn() },
    studySession: { findMany: jest.fn() },
    task: { findMany: jest.fn() },
  };
  const service = new InsightsService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('InsightsService', () => {
  it('adds planned and actual minutes per subject and per day', async () => {
    const { service, prisma } = build();
    prisma.studySlot.findMany.mockResolvedValue([
      { taskId: 'task-1', date: new Date('2026-12-06T00:00:00.000Z'), durationMinutes: 50 },
      { taskId: 'task-2', date: new Date('2026-12-07T00:00:00.000Z'), durationMinutes: 45 },
    ]);
    prisma.studySession.findMany.mockResolvedValue([
      { taskId: 'task-1', startedAt: new Date('2026-12-06T10:00:00.000Z'), actualMinutes: 40, outcome: 'PARTIAL' },
      { taskId: 'task-1', startedAt: new Date('2026-12-06T12:00:00.000Z'), actualMinutes: 50, outcome: 'DONE' },
    ]);
    prisma.task.findMany.mockResolvedValue([
      { id: 'task-1', subjectId: 's-1', subject: { name: 'Networks', color: '#22d3ee' } },
      { id: 'task-2', subjectId: 's-2', subject: { name: 'OS', color: '#a78bfa' } },
    ]);

    const week = await service.weekly('user-1', '2026-12-06', 7);

    expect(week.plannedMinutes).toBe(95);
    expect(week.actualMinutes).toBe(90);
    expect(week.adherence).toBe(0.95);
    expect(week.bySubject[0]).toMatchObject({ subject: 'Networks', plannedMinutes: 50, actualMinutes: 90 });
    expect(week.perDay[0]).toMatchObject({ date: '2026-12-06', plannedMinutes: 50, actualMinutes: 90, sittings: 2 });
    expect(week.perDay[0].outcomes).toEqual({ DONE: 1, PARTIAL: 1, SKIPPED: 0 });
    expect(week.perDay).toHaveLength(7);
  });

  it('reports adherence as null when nothing was planned', async () => {
    const { service, prisma } = build();
    prisma.studySlot.findMany.mockResolvedValue([]);
    prisma.studySession.findMany.mockResolvedValue([]);
    prisma.task.findMany.mockResolvedValue([]);
    const week = await service.weekly('user-1', '2026-12-06', 3);
    expect(week.adherence).toBeNull();
    expect(week.bySubject).toEqual([]);
    expect(week.perDay).toHaveLength(3);
  });

  it('counts a skipped sitting as zero minutes but still counts the sitting', async () => {
    const { service, prisma } = build();
    prisma.studySlot.findMany.mockResolvedValue([
      { taskId: 'task-1', date: new Date('2026-12-06T00:00:00.000Z'), durationMinutes: 50 },
    ]);
    prisma.studySession.findMany.mockResolvedValue([
      { taskId: 'task-1', startedAt: new Date('2026-12-06T09:00:00.000Z'), actualMinutes: 0, outcome: 'SKIPPED' },
    ]);
    prisma.task.findMany.mockResolvedValue([
      { id: 'task-1', subjectId: 's-1', subject: { name: 'Networks', color: null } },
    ]);
    const week = await service.weekly('user-1', '2026-12-06', 1);
    expect(week.actualMinutes).toBe(0);
    expect(week.adherence).toBe(0);
    expect(week.perDay[0].sittings).toBe(1);
    expect(week.perDay[0].outcomes.SKIPPED).toBe(1);
  });
});
