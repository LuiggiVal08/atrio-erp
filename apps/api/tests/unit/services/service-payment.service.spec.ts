import { ServicePaymentService } from '../../../src/modules/services/application/service-payment.service';
import { SERVICES_REPOSITORY } from '../../../src/modules/services/domain/services.repository.interface';

const bill = {
  id: 'bill-1',
  tenantId: 'tenant-1',
  serviceId: 'service-1',
  period: '2026-11',
  amount: 100,
  paidAmount: 0,
  igtfAmount: 0,
  currency: 'VES',
  status: 'PENDING',
  branchId: null,
  partnerId: null,
  dueDate: null,
  notes: null,
  createdById: 'user-1',
  updatedById: 'user-1',
  paidAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
  serviceName: 'Internet',
};

const resolvedRate = {
  exchangeRate: 1,
  currencyRateId: null,
  baseAmount: 100,
  appliedDocumentAmount: 100,
  baseCurrency: 'VES',
  documentToBaseRate: 1,
  igtfRate: 0,
  igtfAmount: 0,
  igtfBaseAmount: 0,
};

const buildHarness = (rate: any = resolvedRate, convertedAmount = 100) => {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    paymentLine: { findUnique: jest.fn().mockResolvedValue(null) },
    cashMovement: { create: jest.fn() },
    bankAccount: { updateMany: jest.fn() },
    bankMovement: { create: jest.fn() },
    wallet: { updateMany: jest.fn() },
    walletMovement: { create: jest.fn() },
  };
  const repo = {
    findBill: jest.fn().mockResolvedValue(bill),
    updateBill: jest.fn().mockImplementation(async (_id, _tenant, _expected, patch) => ({
      ...bill,
      ...patch,
      status: patch.status ?? bill.status,
    })),
  };
  const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) };
  const rates = {
    resolve: jest.fn().mockResolvedValue(rate),
    convert: jest.fn().mockResolvedValue({
      amount: convertedAmount,
      exchangeRate: 1,
      currencyRateId: null,
      rate: 1,
    }),
  };
  const currencies = {
    assertCurrencyEnabled: jest.fn(async (_tenant: string, currency: string) => currency),
  };
  const destinations = { resolve: jest.fn() };
  const cashBalances = { adjust: jest.fn() };
  const paymentLines = { record: jest.fn() };
  const audit = { log: jest.fn() };
  const service = new ServicePaymentService(
    repo as any,
    prisma as any,
    rates as any,
    destinations as any,
    cashBalances as any,
    paymentLines as any,
    currencies as any,
    audit as any,
  );
  const input = {
    tenantId: 'tenant-1',
    userId: 'user-1',
    billId: bill.id,
    amount: 100,
    currency: 'VES',
    paymentMethod: 'external',
    destinationType: 'EXTERNAL' as const,
    paymentReference: 'Pago dueño',
  };
  return {
    service,
    repo,
    prisma,
    rates,
    destinations,
    cashBalances,
    paymentLines,
    audit,
    tx,
    input,
  };
};

describe('ServicePaymentService', () => {
  it('marks the bill paid and records a payment line for an external payment', async () => {
    const h = buildHarness();
    const result = await h.service.pay(h.input);

    expect(result.appliedAmount).toBe(100);
    expect(result.destinationType).toBe('EXTERNAL');
    expect(h.repo.updateBill).toHaveBeenCalledWith(
      bill.id,
      'tenant-1',
      'PENDING',
      expect.objectContaining({ paidAmount: 100, status: 'PAID' }),
      h.tx,
    );
    expect(h.paymentLines.record).toHaveBeenCalledTimes(1);
    expect(h.paymentLines.record).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: 'service_bill',
        documentId: bill.id,
        lines: [
          expect.objectContaining({ destinationType: 'EXTERNAL', appliedDocumentAmount: 100 }),
        ],
      }),
    );
    expect(h.cashBalances.adjust).not.toHaveBeenCalled();
    expect(h.tx.cashMovement.create).not.toHaveBeenCalled();
    expect(h.tx.bankAccount.updateMany).not.toHaveBeenCalled();
    expect(h.tx.wallet.updateMany).not.toHaveBeenCalled();
    expect(h.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SERVICE_BILL_PAYMENT',
        entityType: 'ServiceBill',
      }),
    );
  });

  it('keeps status PENDING for a partial payment', async () => {
    const h = buildHarness();
    h.repo.findBill.mockResolvedValue({ ...bill, amount: 200, paidAmount: 50 });
    h.rates.resolve.mockResolvedValue({
      ...resolvedRate,
      baseAmount: 50,
      appliedDocumentAmount: 50,
    });
    const result = await h.service.pay({ ...h.input, amount: 50 });

    expect(result.appliedAmount).toBe(50);
    expect(h.repo.updateBill).toHaveBeenCalledWith(
      bill.id,
      'tenant-1',
      'PENDING',
      expect.objectContaining({ paidAmount: 100, status: 'PENDING' }),
      h.tx,
    );
  });

  it('computes IGTF from the FX gross amount and applies the net amount to the bill', async () => {
    const fxRate = {
      exchangeRate: 40,
      currencyRateId: 'rate-1',
      baseAmount: 4123.6,
      appliedDocumentAmount: 4000,
      baseCurrency: 'VES',
      documentToBaseRate: 40,
      igtfRate: 0.03,
      igtfAmount: 3.09,
      igtfBaseAmount: 123.6,
    };
    const h = buildHarness(fxRate, 4123.6);
    h.repo.findBill.mockResolvedValue({ ...bill, amount: 4000 });
    const result = await h.service.pay({ ...h.input, amount: 103.09, currency: 'USD' });

    expect(h.rates.convert).toHaveBeenCalledWith(
      expect.objectContaining({
        fromCurrency: 'USD',
        toCurrency: 'VES',
        amount: 103.09,
      }),
    );
    expect(result.appliedAmount).toBe(4000);
    expect(result.igtfAmount).toBeCloseTo(123.6, 2);
    expect(h.repo.updateBill).toHaveBeenCalledWith(
      bill.id,
      'tenant-1',
      'PENDING',
      expect.objectContaining({ paidAmount: 4000, igtfAmount: 123.6, status: 'PAID' }),
      h.tx,
    );
  });

  it('rejects a duplicate idempotency key', async () => {
    const h = buildHarness();
    h.tx.paymentLine.findUnique.mockResolvedValue({ id: 'line-1' });
    await expect(h.service.pay(h.input)).rejects.toThrow('Este pago ya fue registrado');
    expect(h.repo.updateBill).not.toHaveBeenCalled();
  });
});
