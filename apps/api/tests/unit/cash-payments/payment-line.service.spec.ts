import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { CashBalanceService } from '../../../src/modules/cash-payments/application/cash-balance.service';
import {
  PaymentLineService,
  normalizeDenominationBreakdown,
} from '../../../src/modules/cash-payments/application/payment-line.service';

describe('PaymentLineService', () => {
  const prisma = {
    cashMovement: { create: jest.fn() },
    paymentLine: { createMany: jest.fn() },
  } as unknown as PrismaService;
  const balances = { adjust: jest.fn() } as unknown as CashBalanceService;
  const service = new PaymentLineService(prisma, balances);

  beforeEach(() => jest.clearAllMocks());

  it('normalizes a valid physical denomination breakdown', () => {
    expect(normalizeDenominationBreakdown({ '100': 2, '50': 1 }, 250)).toEqual({
      '100': 2,
      '50': 1,
    });
  });

  it('rejects a breakdown that does not match the movement amount', () => {
    expect(() => normalizeDenominationBreakdown({ '100': 2 }, 250)).toThrow(
      /no coincide con el monto/,
    );
  });

  it('persists withholding metadata on payment lines', async () => {
    (prisma.paymentLine.createMany as jest.Mock).mockResolvedValue({ count: 1 });

    await service.record({
      tenantId: 't1',
      documentType: 'sales_invoice',
      documentId: 'doc-1',
      lines: [
        {
          method: 'TRANSFER',
          destinationType: 'BANK_ACCOUNT',
          currency: 'VES',
          amount: 97,
          withholdingAmount: 3,
          withholdingBaseAmount: 100,
          withholdingTaxType: 'ISR',
        },
      ],
    });

    expect(prisma.paymentLine.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          withholdingAmount: 3,
          withholdingBaseAmount: 100,
          withholdingTaxType: 'ISR',
          lineType: 'PAYMENT',
        }),
      ],
      skipDuplicates: true,
    });
  });

  it('persists the physical breakdown on manual movements', async () => {
    (prisma.cashMovement.create as jest.Mock).mockResolvedValue({ id: 'movement-1' });

    await service.recordCashEffect({
      tenantId: 't1',
      registerId: 'reg-1',
      sessionId: 'session-1',
      currency: 'VES',
      amount: 250,
      direction: 'in',
      movementType: 'TOP_UP',
      reason: 'reposición',
      userId: 'user-1',
      denominationBreakdown: { '100': 2, '50': 1 },
    });

    expect(prisma.cashMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        registerId: 'reg-1',
        sessionId: 'session-1',
        amount: 250,
        currency: 'VES',
        denominationBreakdown: { '100': 2, '50': 1 },
      }),
    });
  });
});
