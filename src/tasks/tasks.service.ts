import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Task, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

export const DEFAULT_ESTIMATED_MINUTES = 30;

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string, query: QueryTasksDto): Promise<Task[]> {
    return this.prisma.task.findMany({
      where: {
        userId,
        status: query.status ?? TaskStatus.ACTIVE,
        ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      },
      orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(userId: string, dto: CreateTaskDto): Promise<Task> {
    const subject = await this.prisma.subject.findFirst({
      where: { id: dto.subjectId, userId },
      select: { id: true },
    });
    if (!subject) {
      throw new BadRequestException('subjectId must be one of your subjects');
    }
    return this.prisma.task.create({
      data: {
        userId,
        subjectId: dto.subjectId,
        title: dto.title.trim(),
        notes: dto.notes ?? null,
        difficulty: dto.difficulty ?? 'MEDIUM',
        estimatedMinutes: dto.estimatedMinutes ?? DEFAULT_ESTIMATED_MINUTES,
        deadline: dto.deadline ? new Date(`${dto.deadline}T00:00:00.000Z`) : null,
        priority: dto.priority ?? 3,
        dueAt: null,
      },
    });
  }

  async update(userId: string, id: string, dto: UpdateTaskDto): Promise<Task> {
    await this.getOwned(userId, id);
    const data: Prisma.TaskUpdateInput = {
      title: dto.title?.trim(),
      notes: dto.notes,
      difficulty: dto.difficulty,
      estimatedMinutes: dto.estimatedMinutes,
      priority: dto.priority,
      status: dto.status,
    };
    if (dto.deadline) {
      data.deadline = new Date(`${dto.deadline}T00:00:00.000Z`);
    }
    if (dto.subjectId) {
      const subject = await this.prisma.subject.findFirst({
        where: { id: dto.subjectId, userId },
        select: { id: true },
      });
      if (!subject) {
        throw new BadRequestException('subjectId must be one of your subjects');
      }
      data.subject = { connect: { id: dto.subjectId } };
    }
    return this.prisma.task.update({ where: { id }, data });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.getOwned(userId, id);
    await this.prisma.task.delete({ where: { id } });
  }

  async getOwned(userId: string, id: string): Promise<Task> {
    const task = await this.prisma.task.findFirst({ where: { id, userId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }
}
