import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

function build() {
  const prisma = {
    subject: { findFirst: jest.fn().mockResolvedValue({ id: 'subj-1' }) },
    task: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'task-1', ...data }),
      ),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'task-1', ...data }),
      ),
      delete: jest.fn().mockResolvedValue({ id: 'task-1' }),
    },
  };
  return { service: new TasksService(prisma as unknown as PrismaService), prisma };
}

describe('TasksService', () => {
  it('creates a task with sensible defaults and a UTC deadline', async () => {
    const { service, prisma } = build();
    const task = await service.create('user-1', {
      title: '  Chapter 4  ',
      subjectId: 'subj-1',
      deadline: '2026-12-20',
    });
    const data = prisma.task.create.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toMatchObject({
      userId: 'user-1',
      title: 'Chapter 4',
      difficulty: 'MEDIUM',
      estimatedMinutes: 30,
      priority: 3,
    });
    expect((data.deadline as Date).toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(task).toMatchObject({ title: 'Chapter 4' });
  });

  it('rejects a subject that belongs to somebody else', async () => {
    const { service, prisma } = build();
    prisma.subject.findFirst.mockResolvedValue(null);
    await expect(
      service.create('user-1', { title: 'Task', subjectId: 'subj-of-other-user' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('marks a task done through an update', async () => {
    const { service, prisma } = build();
    prisma.task.findFirst.mockResolvedValue({ id: 'task-1', userId: 'user-1' });
    await service.update('user-1', 'task-1', { status: 'DONE' });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task-1' },
      data: expect.objectContaining({ status: 'DONE' }),
    });
  });

  it('refuses to update a task the user does not own', async () => {
    const { service, prisma } = build();
    await expect(service.update('user-2', 'task-1', { title: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('lists active tasks by default', async () => {
    const { service, prisma } = build();
    await service.list('user-1', {});
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1', status: 'ACTIVE' } }),
    );
  });
});
