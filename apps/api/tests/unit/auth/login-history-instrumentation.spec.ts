import * as bcrypt from 'bcryptjs';

import { LoginUseCase } from '../../../src/modules/auth/application/login.use-case';
import { AuthRepository } from '../../../src/modules/auth/domain/auth.repository.interface';

describe('LoginUseCase audit instrumentation', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const loginHistory = { record: jest.fn() };
  const systemEvents = { record: jest.fn() };
  const authRepository = {
    findUserByEmail: jest.fn(),
    updateLoginAttempts: jest.fn(),
  } as unknown as AuthRepository;
  const prisma = {
    tenant: { findUnique: jest.fn().mockResolvedValue({ enabledModules: [], settings: {} }) },
    user: { findUnique: jest.fn().mockResolvedValue({ roles: [] }) },
  };

  const useCase = new LoginUseCase(
    authRepository,
    prisma as never,
    loginHistory as never,
    systemEvents as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('records a successful login with request metadata', async () => {
    const passwordHash = await bcrypt.hash('Pass123!', 10);
    (authRepository.findUserByEmail as jest.Mock).mockResolvedValue({
      id: 'user-1',
      email: 'admin@acme.com',
      passwordHash,
      name: 'Admin',
      status: 'active',
      tenantId,
      locale: 'es',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
    });

    await useCase.execute({
      email: 'admin@acme.com',
      password: 'Pass123!',
      tenantId,
      ipAddress: '10.0.0.1',
      userAgent: 'test-agent',
    });

    expect(loginHistory.record).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        email: 'admin@acme.com',
        status: 'SUCCESS',
        ipAddress: '10.0.0.1',
        userAgent: 'test-agent',
      }),
    );
  });

  it('records failed credentials without blocking the unauthorized response', async () => {
    (authRepository.findUserByEmail as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({ email: 'nobody@acme.com', password: 'bad', tenantId }),
    ).rejects.toThrow('Invalid credentials');

    expect(loginHistory.record).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        failureReason: 'INVALID_CREDENTIALS',
      }),
    );
  });

  it('emits a system event when the account reaches the lock threshold', async () => {
    const passwordHash = await bcrypt.hash('Wrong', 10);
    (authRepository.findUserByEmail as jest.Mock).mockResolvedValue({
      id: 'user-1',
      email: 'admin@acme.com',
      passwordHash,
      status: 'active',
      tenantId,
      locale: 'es',
      failedLoginAttempts: 4,
      lockedUntil: null,
      deletedAt: null,
    });

    await expect(
      useCase.execute({ email: 'admin@acme.com', password: 'Wrong!', tenantId }),
    ).rejects.toThrow('Invalid credentials');

    expect(systemEvents.record).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'WARN',
        type: 'ACCOUNT_LOCKED',
      }),
    );
  });
});
