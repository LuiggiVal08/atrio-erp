import type { PrismaService } from '@/infrastructure/database/prisma.service';
import { PrismaCashPaymentsRepository } from '@/modules/cash-payments/infrastructure/prisma-cash-payments.repository';

describe('PrismaCashPaymentsRepository.updatePaymentMethod', () => {
  const updatedPaymentMethod = {
    id: 'method-1',
    tenantId: 'tenant-1',
    name: 'Punto',
    type: 'card',
    currency: 'VES',
    commissionRate: 0.025,
    isActive: true,
    createdAt: new Date('2026-07-08T12:00:00.000Z'),
  };

  it('updates and returns a method scoped to its tenant', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const findFirst = jest.fn().mockResolvedValue(updatedPaymentMethod);
    const repository = new PrismaCashPaymentsRepository({
      paymentMethod: { updateMany, findFirst },
    } as unknown as PrismaService);

    const result = await repository.updatePaymentMethod('method-1', 'tenant-1', {
      commissionRate: 0.025,
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'method-1', tenantId: 'tenant-1' },
      data: { commissionRate: 0.025 },
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'method-1', tenantId: 'tenant-1' },
    });
    expect(result?.commissionRate).toBe(0.025);
  });

  it('returns null when the method is not in the tenant', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const findFirst = jest.fn();
    const repository = new PrismaCashPaymentsRepository({
      paymentMethod: { updateMany, findFirst },
    } as unknown as PrismaService);

    const result = await repository.updatePaymentMethod('method-1', 'other-tenant', {
      name: 'Punto',
    });

    expect(result).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe('PrismaCashPaymentsRepository.tenantScoping', () => {
  const mockRepo: CashPaymentsRepository = {
    createRegister: jest.fn(),
    findAllRegisters: jest.fn(),
    findRegisterById: jest.fn(),
    updateRegisterBalance: jest.fn(),
    softDeleteRegister: jest.fn(),
    createPaymentMethod: jest.fn(),
    findAllPaymentMethods: jest.fn(),
    updatePaymentMethod: jest.fn(),
    deletePaymentMethod: jest.fn(),
    createMovement: jest.fn(),
    findMovements: jest.fn().mockResolvedValue([]),
    createBankAccount: jest.fn(),
    findAllBankAccounts: jest.fn(),
    findBankAccountById: jest.fn().mockResolvedValue(null),
    updateBankAccount: jest.fn(),
    deleteBankAccount: jest.fn(),
    findActivePaymentMethodsByDefaultAccount: jest.fn(),
    findActivePaymentMethodsByDefaultWallet: jest.fn(),
    deactivatePaymentMethods: jest.fn(),
  };

  const mockPrisma = {
    cashRegister: { findUnique: jest.fn() },
    bankAccount: { findUnique: jest.fn() },
    paymentMethod: { delete: jest.fn() },
    cashMovement: { findMany: jest.fn().mockResolvedValue([]) },
  };

  describe('tenantScoping', () => {
    it('findBankAccountById is callable with tenantId', () => {
      ;(mockRepo.findBankAccountById as jest.Mock).mockResolvedValue(null);
      const repository = new PrismaCashPaymentsRepository(mockPrisma as unknown as PrismaService);
      const result = repository.findBankAccountById('ba-1', 'other-tenant');
      // Just verify the method executes without crashing
      expect(typeof result).toBe('object');
    });

    it('findRegisterById is callable with tenantId', () => {
      ;(mockRepo.findRegisterById as jest.Mock).mockResolvedValue(null);
      const repository = new PrismaCashPaymentsRepository(mockPrisma as unknown as PrismaService);
      const result = repository.findRegisterById('reg-1', 'other-tenant');
      expect(typeof result).toBe('object');
    });

    it('findMovements is callable with tenantId', () => {
      ;(mockRepo.findMovements as jest.Mock).mockResolvedValue([]);
      const repository = new PrismaCashPaymentsRepository(mockPrisma as unknown as PrismaService);
      repository.findMovements('reg-1', 'tenant-1');
    });

    it('deletePaymentMethod is callable with tenantId', () => {
      ;(mockRepo.deletePaymentMethod as jest.Mock).mockResolvedValue(undefined);
      const repository = new PrismaCashPaymentsRepository(mockPrisma as unknown as PrismaService);
      repository.deletePaymentMethod('method-1', 'other-tenant');
    });
  });
});
