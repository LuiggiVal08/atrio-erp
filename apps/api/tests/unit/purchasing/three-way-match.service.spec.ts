import { ThreeWayMatchService } from '../../../src/modules/purchasing/application/three-way-match.service';

const orderLine = {
  lineId: 'line-1',
  description: 'Tubo PVC',
  unitPrice: 100,
  productId: 'product-1',
  warehouseId: 'warehouse-1',
  quantity: 10,
  receivedQuantity: 8,
  unitOfMeasure: 'm',
  note: null,
  taxes: [
    {
      taxType: 'IVA_DEBIT',
      baseImponible: 1000,
      percentage: 16,
      amount: 160,
      isWithholding: false,
    },
    { taxType: 'RETE_IVA', baseImponible: 160, percentage: 75, amount: 120, isWithholding: true },
  ],
};

const buildHarness = () => {
  const repo = {
    findOrderLines: jest.fn().mockResolvedValue([orderLine]),
    findInvoiceQuantitiesByOrderLines: jest.fn().mockResolvedValue(new Map<string, number>()),
  };
  const prisma = {
    tenant: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ settings: { purchasing: { invoicePriceTolerancePct: 1 } } }),
    },
    purchaseOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'po-1', status: 'received' }) },
  };
  return { service: new ThreeWayMatchService(repo as any, prisma as any), repo, prisma };
};

describe('ThreeWayMatchService', () => {
  it('matches quantities against net received quantity and computes fiscal credit', async () => {
    const { service } = buildHarness();
    const result = await service.evaluate({
      tenantId: 'tenant-1',
      orderId: 'po-1',
      permissions: [],
      lines: [
        {
          documentLineId: 'line-1',
          quantity: 5,
          unitPrice: 100,
          taxes: [
            {
              taxType: 'IVA_DEBIT',
              baseImponible: 500,
              percentage: 16,
              amount: 80,
              isWithholding: false,
            },
            {
              taxType: 'RETE_IVA',
              baseImponible: 80,
              percentage: 75,
              amount: 60,
              isWithholding: true,
            },
          ],
        },
      ],
    });

    expect(result.matchStatus).toBe('matched');
    expect(result.creditFiscalAmount).toBe(80);
    expect(result.variances).toEqual([]);
  });

  it('rejects an invoice that exceeds already invoiced received quantity', async () => {
    const { service, repo } = buildHarness();
    repo.findInvoiceQuantitiesByOrderLines.mockResolvedValue(new Map([['line-1', 6]]));

    await expect(
      service.evaluate({
        tenantId: 'tenant-1',
        orderId: 'po-1',
        permissions: [],
        lines: [{ documentLineId: 'line-1', quantity: 3, unitPrice: 100 }],
      }),
    ).rejects.toThrow('exceeds the net received quantity');
  });

  it('rejects price variances without the variance permission', async () => {
    const { service } = buildHarness();

    await expect(
      service.evaluate({
        tenantId: 'tenant-1',
        orderId: 'po-1',
        permissions: [],
        lines: [{ documentLineId: 'line-1', quantity: 1, unitPrice: 110 }],
      }),
    ).rejects.toThrow('requires purchasing:invoice:approve-variance');
  });

  it('requires supplier acceptance for a different invoice currency and compares using frozen official rates', async () => {
    const { service, prisma } = buildHarness();
    prisma.purchaseOrder.findFirst.mockResolvedValue({
      id: 'po-1',
      status: 'received',
      currency: 'USD',
      exchangeRate: 5,
      officialRate: 4,
      baseCurrency: 'VES',
    });
    const context = {
      tenantId: 'tenant-1',
      orderId: 'po-1',
      invoiceCurrency: 'EUR',
      invoiceBaseCurrency: 'VES',
      invoiceExchangeRate: 8,
      lines: [{ documentLineId: 'line-1', quantity: 1, unitPrice: 50 }],
      permissions: ['purchasing:invoice:approve-variance'],
      varianceReason: 'Supplier confirmed alternate settlement currency',
    };

    await expect(service.evaluate(context)).rejects.toThrow('Supplier acceptance is required');

    const result = await service.evaluate({ ...context, supplierAcceptedCurrency: true });
    expect(result.matchDetails).toMatchObject({ orderExchangeRate: 4, invoiceExchangeRate: 8 });
    expect(result.variances.some((variance) => variance.type === 'PRICE')).toBe(false);
  });

  it('reports blocked matching when an authorized tax variance is supplied', async () => {
    const { service } = buildHarness();
    const result = await service.evaluate({
      tenantId: 'tenant-1',
      orderId: 'po-1',
      permissions: ['purchasing:invoice:approve-variance'],
      varianceReason: 'Supplier corrected the withholding rate',
      lines: [
        {
          documentLineId: 'line-1',
          quantity: 1,
          unitPrice: 100,
          taxes: [
            {
              taxType: 'RETE_IVA',
              baseImponible: 16,
              percentage: 50,
              amount: 8,
              isWithholding: true,
            },
          ],
        },
      ],
    });

    expect(result.matchStatus).toBe('blocked');
    expect(result.variances.some((variance) => variance.taxType === 'RETE_IVA')).toBe(true);
  });

  it('matches against purchaseOrderLineId or lineId when documentLineId points to the invoice document line', async () => {
    const { service, repo } = buildHarness();
    repo.findInvoiceQuantitiesByOrderLines.mockResolvedValue(new Map([['line-1', 2]]));

    const result = await service.evaluate({
      tenantId: 'tenant-1',
      orderId: 'po-1',
      permissions: [],
      lines: [
        {
          documentLineId: 'invoice-doc-line-1',
          purchaseOrderLineId: 'line-1',
          quantity: 4,
          unitPrice: 100,
          taxes: [
            {
              taxType: 'IVA_DEBIT',
              baseImponible: 400,
              percentage: 16,
              amount: 64,
              isWithholding: false,
            },
            {
              taxType: 'RETE_IVA',
              baseImponible: 64,
              percentage: 75,
              amount: 48,
              isWithholding: true,
            },
          ],
        },
      ],
    });

    expect(result.matchStatus).toBe('matched');
    expect(repo.findInvoiceQuantitiesByOrderLines).toHaveBeenCalledWith(
      'tenant-1',
      ['line-1'],
      undefined,
      undefined,
    );
  });
});
