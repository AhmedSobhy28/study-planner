import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubjectsService } from './subjects.service';

function build() {
  const prisma = {
    subject: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'subj-1', ...data }),
      ),
      update: jest.fn().mockResolvedValue({ id: 'subj-1' }),
      delete: jest.fn().mockResolvedValue({ id: 'subj-1' }),
    },
  };
  return { service: new SubjectsService(prisma as unknown as PrismaService), prisma };
}

describe('SubjectsService', () => {
  it('creates a subject under the signed-in user and trims the name', async () => {
    const { service, prisma } = build();
    const subject = await service.create('user-1', { name: '  Organic Chemistry ', color: '#2563eb' });
    expect(prisma.subject.create).toHaveBeenCalledWith({
      data: { userId: 'user-1', name: 'Organic Chemistry', color: '#2563eb' },
    });
    expect(subject).toMatchObject({ name: 'Organic Chemistry' });
  });

  it('turns a duplicate name into a conflict instead of a 500', async () => {
    const { service, prisma } = build();
    prisma.subject.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '5' }),
    );
    await expect(service.create('user-1', { name: 'Maths' })).rejects.toBeInstanceOf(ConflictException);
  });

  it("does not touch another user's subject", async () => {
    const { service, prisma } = build();
    await expect(service.update('user-2', 'subj-1', { name: 'Hacked' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.subject.update).not.toHaveBeenCalled();
  });

  it('deletes only after an ownership check', async () => {
    const { service, prisma } = build();
    prisma.subject.findFirst.mockResolvedValue({ id: 'subj-1', userId: 'user-1' });
    await service.remove('user-1', 'subj-1');
    expect(prisma.subject.findFirst).toHaveBeenCalledWith({ where: { id: 'subj-1', userId: 'user-1' } });
    expect(prisma.subject.delete).toHaveBeenCalledWith({ where: { id: 'subj-1' } });
  });
});
