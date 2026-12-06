import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

interface UserStub {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
}

function build(overrides: { user?: UserStub | null } = {}) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(overrides.user ?? null),
      create: jest.fn().mockImplementation(({ data }: { data: Omit<UserStub, 'id'> }) =>
        Promise.resolve({ id: 'user-1', ...data }),
      ),
    },
  };
  const jwt = { sign: jest.fn().mockReturnValue('signed.jwt.token') };
  const service = new AuthService(prisma as unknown as PrismaService, jwt as unknown as JwtService);
  return { service, prisma, jwt };
}

describe('AuthService', () => {
  it('registers a user with a hashed password, never the plain one', async () => {
    const { service, prisma } = build();
    const result = await service.register({
      email: ' Student@Example.com ',
      name: ' Ahmed ',
      password: 'correct horse battery',
    });
    const data = prisma.user.create.mock.calls[0][0].data as UserStub;
    expect(data.email).toBe('student@example.com');
    expect(data.name).toBe('Ahmed');
    expect(data.passwordHash).not.toContain('correct horse');
    expect(await bcrypt.compare('correct horse battery', data.passwordHash)).toBe(true);
    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.user).toEqual({ id: 'user-1', email: 'student@example.com', name: 'Ahmed' });
  });

  it('refuses to register an email that already exists', async () => {
    const { service } = build({ user: { id: 'u', email: 'a@b.com', name: 'A', passwordHash: 'x' } });
    await expect(
      service.register({ email: 'a@b.com', name: 'A', password: 'password123' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in with the right password and signs a token with the user id', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    const { service, jwt } = build({
      user: { id: 'user-9', email: 'a@b.com', name: 'A', passwordHash },
    });
    const result = await service.login({ email: 'A@B.com', password: 'password123' });
    expect(result.accessToken).toBe('signed.jwt.token');
    expect(jwt.sign).toHaveBeenCalledWith({ sub: 'user-9', email: 'a@b.com' });
  });

  it('rejects a wrong password', async () => {
    const passwordHash = await bcrypt.hash('password123', 4);
    const { service } = build({
      user: { id: 'user-9', email: 'a@b.com', name: 'A', passwordHash },
    });
    await expect(service.login({ email: 'a@b.com', password: 'wrong-password' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('gives the same error for an unknown email, so accounts cannot be probed', async () => {
    const { service } = build({ user: null });
    await expect(service.login({ email: 'nobody@b.com', password: 'password123' })).rejects.toThrow(
      'Invalid email or password',
    );
  });
});
