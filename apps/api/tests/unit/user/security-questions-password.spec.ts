import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { UserController } from '../../../src/modules/user/infrastructure/user.controller';

describe('UserController security questions password gate', () => {
  const passwordHash = bcrypt.hashSync('secret123', 10);
  const prisma = {
    user: { findUnique: jest.fn() },
    userSecurityQuestion: { deleteMany: jest.fn(), createMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const controller = new UserController({} as any, {} as any, prisma as any);
  const answers = [
    { position: 1, question: '¿Cuál fue tu primera escuela?', answer: 'respuesta 1' },
    { position: 2, question: '¿Cuál fue el nombre de tu primera mascota?', answer: 'respuesta 2' },
    {
      position: 3,
      question: '¿Cuál es el nombre de tu ciudad de nacimiento?',
      answer: 'respuesta 3',
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({ passwordHash });
    prisma.$transaction.mockImplementation((operations: unknown[]) => Promise.all(operations));
  });

  it('verifies the current password before unlocking the form', async () => {
    await expect(
      controller.verifyPassword({ password: 'secret123' } as any, { id: 'u1' }),
    ).resolves.toEqual({ verified: true });

    await expect(
      controller.verifyPassword({ password: 'wrong' } as any, { id: 'u1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to replace the questions when the password is wrong', async () => {
    await expect(
      controller.updateSecurityQuestions({ currentPassword: 'wrong', answers } as any, {
        id: 'u1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('stores the questions when the password matches', async () => {
    await expect(
      controller.updateSecurityQuestions({ currentPassword: 'secret123', answers } as any, {
        id: 'u1',
      }),
    ).resolves.toEqual({ configured: true });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
