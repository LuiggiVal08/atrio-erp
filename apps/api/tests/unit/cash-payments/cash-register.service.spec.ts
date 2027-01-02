import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { CashRegisterService } from '../../../src/modules/cash-payments/application/cash-register.service';
import { CashPaymentsRepository } from '../../../src/modules/cash-payments/domain/cash-payments.repository.interface';

describe('CashRegisterService', () => {
  let service: CashRegisterService;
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
    findMovements: jest.fn(),
    createBankAccount: jest.fn(),
    findAllBankAccounts: jest.fn(),
    findBankAccountById: jest.fn(),
    updateBankAccount: jest.fn(),
    deleteBankAccount: jest.fn(),
    findActivePaymentMethodsByDefaultAccount: jest.fn(),
    findActivePaymentMethodsByDefaultWallet: jest.fn(),
    deactivatePaymentMethods: jest.fn(),
  };

  const mockPrisma = {
    branch: { findFirst: jest.fn() },
    cashRegister: { findFirst: jest.fn(), update: jest.fn() },
    posSession: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
    cashMovement: { findMany: jest.fn() },
    cashDenominationCount: { findMany: jest.fn() },
    tenant: { findUnique: jest.fn() },
    currencyRate: { findMany: jest.fn() },
  };

  beforeEach(() => {
    service = new CashRegisterService(mockRepo, mockPrisma as unknown as PrismaService);
    jest.clearAllMocks();
  });

  it('should create a register', async () => {
    (mockPrisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: 'branch-1', name: 'Sede' });
    (mockRepo.createRegister as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      name: 'Caja Principal',
      balance: 0,
      currency: 'VED',
    });
    const result = await service.create({
      tenantId: 't1',
      name: 'Caja Principal',
      currency: 'VED',
    });
    expect(result).toHaveProperty('id', 'reg-1');
  });

  it('updates an existing register for the tenant', async () => {
    (mockPrisma.cashRegister.findFirst as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      tenantId: 't1',
      branchId: 'branch-1',
    });
    (mockPrisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: 'branch-1', name: 'Sede' });
    (mockPrisma.cashRegister.update as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      name: 'Caja Editada',
      isActive: false,
    });

    const result = await service.update('reg-1', 't1', {
      name: 'Caja Editada',
      isActive: false,
      currency: 'VES',
    });

    expect(mockPrisma.cashRegister.update).toHaveBeenCalledWith({
      where: { id: 'reg-1', tenantId: 't1' },
      data: expect.objectContaining({
        name: 'Caja Editada',
        isActive: false,
        currency: 'VES',
        branchId: 'branch-1',
      }),
    });
    expect(result).toHaveProperty('name', 'Caja Editada');
  });

  it('should list registers', async () => {
    (mockRepo.findAllRegisters as jest.Mock).mockResolvedValue([{ id: 'reg-1' }]);
    const result = await service.findAll('t1');
    expect(result).toHaveLength(1);
  });

  it('aggregates every movement and separates physical cash from digital totals per currency', async () => {
    (mockPrisma.cashRegister.findFirst as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      name: 'Caja Principal',
      currency: 'VES',
      balance: 0,
      isActive: true,
    });
    (mockPrisma.posSession.findFirst as jest.Mock).mockResolvedValue(null);
    (mockPrisma.cashMovement.findMany as jest.Mock).mockResolvedValue([
      {
        type: 'in',
        amount: 545,
        currency: 'VES',
        exchangeRate: 10.9,
        baseAmount: 5940.5,
        paymentMethod: 'mobile_payment',
      },
      {
        type: 'in',
        amount: 20,
        currency: 'USD',
        exchangeRate: 54.5,
        baseAmount: 1090,
        paymentMethod: 'cash',
      },
      {
        type: 'in',
        amount: 20,
        currency: 'USD',
        exchangeRate: 54.5,
        baseAmount: 1090,
        paymentMethod: 'digital',
      },
    ]);

    const detail = await service.getDetail('reg-1', 't1');

    expect(mockPrisma.cashMovement.findMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
    expect(detail.totals.cashByCurrency).toEqual([{ currency: 'USD', amount: 20 }]);
    expect(detail.totals.payments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          method: 'mobile_payment',
          currency: 'VES',
          amount: 545,
          baseAmount: 5940.5,
        }),
        expect.objectContaining({
          method: 'digital',
          currency: 'USD',
          amount: 20,
          baseAmount: 1090,
        }),
      ]),
    );
    expect(detail.totals.digitalByCurrency).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ currency: 'VES', amount: 545, baseAmount: 5940.5 }),
        expect.objectContaining({ currency: 'USD', amount: 20, baseAmount: 1090 }),
      ]),
    );
  });

  it('computes expected cash per currency and converts it to base with registered rates', async () => {
    (mockPrisma.cashRegister.findFirst as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      name: 'Caja Principal',
      currency: 'VES',
      balance: 0,
      isActive: true,
    });
    (mockPrisma.posSession.findFirst as jest.Mock).mockResolvedValue({
      id: 'session-1',
      openingBalance: 100,
      openingByCurrency: { VES: 100 },
      openedAt: new Date('2026-11-20T08:00:00Z'),
      user: null,
    });
    (mockPrisma.cashMovement.findMany as jest.Mock).mockResolvedValue([
      { type: 'in', amount: 3700, currency: 'VES', baseAmount: 3700, paymentMethod: 'cash' },
      { type: 'in', amount: 50, currency: 'EUR', baseAmount: 50, paymentMethod: 'cash' },
      { type: 'in', amount: 600, currency: 'USD', baseAmount: 600, paymentMethod: 'cash' },
    ]);
    (mockPrisma.tenant.findUnique as jest.Mock).mockResolvedValue({ baseCurrency: 'VES' });
    (mockPrisma.currencyRate.findMany as jest.Mock).mockResolvedValue([
      { fromCurrency: 'EUR', toCurrency: 'VES', rate: 250 },
      { fromCurrency: 'USD', toCurrency: 'VES', rate: 200 },
    ]);

    const detail = await service.getDetail('reg-1', 't1');

    expect(detail.totals.expectedCashByCurrency).toEqual({ VES: 3800, EUR: 50, USD: 600 });
    expect(detail.totals.ratesToBase).toEqual({ VES: 1, EUR: 250, USD: 200 });
    expect(detail.totals.expectedCashBase).toBe(136300);
    expect(detail.totals.expectedCash).toBe(136300);
    expect(detail.totals.unpricedCurrencies).toEqual([]);
  });

  it('reports currencies without a registered rate instead of silently converting at 1:1', async () => {
    (mockPrisma.cashRegister.findFirst as jest.Mock).mockResolvedValue({
      id: 'reg-1',
      name: 'Caja Principal',
      currency: 'VES',
      balance: 0,
      isActive: true,
    });
    (mockPrisma.posSession.findFirst as jest.Mock).mockResolvedValue({
      id: 'session-1',
      openingBalance: 100,
      openingByCurrency: { VES: 100 },
      openedAt: new Date('2026-11-20T08:00:00Z'),
      user: null,
    });
    (mockPrisma.cashMovement.findMany as jest.Mock).mockResolvedValue([
      { type: 'in', amount: 600, currency: 'USD', baseAmount: 600, paymentMethod: 'cash' },
    ]);
    (mockPrisma.tenant.findUnique as jest.Mock).mockResolvedValue({ baseCurrency: 'VES' });
    (mockPrisma.currencyRate.findMany as jest.Mock).mockResolvedValue([]);

    const detail = await service.getDetail('reg-1', 't1');

    expect(detail.totals.unpricedCurrencies).toEqual(['USD']);
  });
});
