import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Subject } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSubjectDto } from './dto/create-subject.dto';
import { UpdateSubjectDto } from './dto/update-subject.dto';

@Injectable()
export class SubjectsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<Subject[]> {
    return this.prisma.subject.findMany({ where: { userId }, orderBy: { name: 'asc' } });
  }

  async create(userId: string, dto: CreateSubjectDto): Promise<Subject> {
    try {
      return await this.prisma.subject.create({
        data: { userId, name: dto.name.trim(), color: dto.color ?? null },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You already have a subject with this name');
      }
      throw error;
    }
  }

  async update(userId: string, id: string, dto: UpdateSubjectDto): Promise<Subject> {
    await this.getOwned(userId, id);
    return this.prisma.subject.update({
      where: { id },
      data: { name: dto.name?.trim(), color: dto.color },
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.getOwned(userId, id);
    await this.prisma.subject.delete({ where: { id } });
  }

  /** Scoped read: another user's subject is a 404, not a 403, so ids do not leak. */
  async getOwned(userId: string, id: string): Promise<Subject> {
    const subject = await this.prisma.subject.findFirst({ where: { id, userId } });
    if (!subject) {
      throw new NotFoundException('Subject not found');
    }
    return subject;
  }
}
