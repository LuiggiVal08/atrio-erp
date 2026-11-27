import { BadRequestException } from '@nestjs/common';
import { QuickSaleService } from '../../../src/modules/pos/application/quick-sale.service';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';

const catalogProduct = (overrides: Record<string, unknown> = {}) => ({
  id: 'product-1',
  name: 'Producto 1',
  sku: 'SKU-1',
  unitPrice: 100,
  baseUnit: 'unidad',
  inventoryBehavior: 'RESALE',
  isService: false,
  isSellable: true,
  blockOnNoStock: true,
  tax: { rate: 16, isActive: true, type: 'IVA' },
  ...overrides,
});

describe('QuickSaleService', () => {
  let service: QuickSaleService;
  let posRepo: { findOpenSession: jest.Mock };
  let prisma: any;
  let eventEmitter: { emit: jest.Mock };
  let destinations: { resolve: jest.Mock };
  let rates: { resolve: jest.Mock; convert: jest.Mock };
  let cashBalances: { adjust: jest.Mock };
  let paymentLines: { record: jest.Mock };
  let currencyConfig: { resolveReferenceCurrency: jest.Mock };
  let idempotency: { claim: jest.Mock; complete: jest.Mock };
  let priceLists: { resolvePrice: jest.Mock };

  const makeInput = (overrides: Record<string, unknown> = {}) => ({
    tenantId: 'tenant-1',
    clientId: CLIENT_ID,
    cashRegisterId: 'register-1',
    subtotal: 100,
    taxAmount: 16,
    total: 116,
    currency: 'VED',
    paymentMethod: 'cash',
    paymentAllocations: [
      { method: 'cash', amount: 116, currency: 'VED', exchangeRate: 1 },
    ],
    items: [{ productId: 'product-1', warehouseId: 'warehouse-1', quantity: 1, unitPrice: 100 }],
    userId: 'user-1',
    ...overrides,
  });

  const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

  beforeEach(() => {
    posRepo = {
      findOpenSession: jest.fn().mockResolvedValue({ id: 'session-1' }),
    };
    prisma = {
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback(prisma)),
      salesOrder: { create: jest.fn().mockResolvedValue({ id: 'order-1' }) },
      cashRegister: {
        findUnique: jest.fn().mockResolvedValue({ branchId: 'branch-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      cashMovement: { createMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn() },
      bankMovement: { create: jest.fn().mockResolvedValue({}) },
      walletMovement: { create: jest.fn().mockResolvedValue({}) },
      bankAccount: { update: jest.fn().mockResolvedValue({}) },
      wallet: { update: jest.fn().mockResolvedValue({}) },
      client: { upsert: jest.fn().mockResolvedValue({ id: 'walk-in-1' }) },
      product: { findMany: jest.fn().mockResolvedValue([catalogProduct()]) },
      document: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'document-1' }) },
      documentSequence: { upsert: jest.fn().mockResolvedValue({ nextValue: 1 }) },
      salesInvoice: { create: jest.fn().mockResolvedValue({ id: 'invoice-1' }) },
      invoiceTaxDetail: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      stock: {
        findUnique: jest.fn().mockResolvedValue({ quantity: 10 }),
        update: jest.fn().mockResolvedValue({}),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
    };
    eventEmitter = { emit: jest.fn() };
    destinations = {
      resolve: jest.fn(async ({ method, currency }: { method: string; currency: string }) => {
        if (method === 'cash') return { type: 'CASH_DRAWER', id: 'register-1' };
        if (method === 'digital') return { type: 'WALLET', id: 'wallet-1', currency };
        return { type: 'BANK_ACCOUNT', id: 'bank-1', currency };
      }),
    };
    rates = {
      resolve: jest.fn(async ({ amount, currency, documentCurrency }: {
        amount: number; currency: string; documentCurrency: string;
      }) => {
        const exchangeRate = currency === 'USD' ? 40 : 1;
        const baseAmount = round2(amount * exchangeRate);
        return {
          exchangeRate,
          currencyRateId: currency === 'USD' ? 'rate-usd-ves' : null,
          baseAmount,
          appliedDocumentAmount: documentCurrency === currency ? amount : baseAmount,
          baseCurrency: 'VES',
          documentToBaseRate: documentCurrency === 'USD' ? 40 : 1,
          igtfRate: 0,
          igtfAmount: 0,
          igtfBaseAmount: 0,
          rateReason: undefined,
        };
      }),
      convert: jest.fn(async ({ amount, fromCurrency, toCurrency }: {
        amount: number; fromCurrency: string; toCurrency: string;
      }) => {
        const rate = fromCurrency === 'USD' && toCurrency === 'VES'
          ? 40
          : fromCurrency === 'VES' && toCurrency === 'USD'
            ? 1 / 40
            : 1;
        return {
          amount: round2(amount * rate),
          exchangeRate: fromCurrency === 'VES' && toCurrency === 'USD' ? 40 : toCurrency === 'VES' ? rate : 1 / rate,
          currencyRateId: 'rate-usd-ves',
          rate,
        };
      }),
    };
    cashBalances = { adjust: jest.fn().mockResolvedValue(0) };
    paymentLines = { record: jest.fn().mockResolvedValue(1) };
    currencyConfig = {
      resolveReferenceCurrency: jest.fn().mockResolvedValue({
        baseCurrency: 'VES',
        currency: 'VES',
        source: 'base',
      }),
    };
    idempotency = {
      claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
      complete: jest.fn().mockResolvedValue(undefined),
    };
    priceLists = { resolvePrice: jest.fn().mockResolvedValue(null) };
    service = new QuickSaleService(
      posRepo as any,
      prisma as any,
      eventEmitter as any,
      destinations as any,
      rates as any,
      cashBalances as any,
      paymentLines as any,
      currencyConfig as any,
      idempotency as any,
      undefined as any,
      priceLists as any,
    );
  });

  it('includes transaction tax in the document total without adding it to the VAT base', async () => {
    rates.resolve.mockResolvedValueOnce({
      exchangeRate: 40,
      currencyRateId: 'rate-usd-ves',
      baseAmount: 119.6,
      appliedDocumentAmount: 116,
      baseCurrency: 'VES',
      documentToBaseRate: 1,
      igtfRate: 0.03,
      igtfAmount: 0.0897,
      igtfBaseAmount: 3.6,
      igtfDocumentAmount: 3.6,
    });

    const result = await service.execute(makeInput({
      currency: 'VES',
      paymentAllocations: [{ method: 'digital', amount: 2.99, currency: 'USD' }],
    }));

    expect(result.grandTotal).toBe(119.6);
    expect(prisma.document.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        taxTotal: 16,
        transactionTaxTotal: 3.6,
        grandTotal: 119.6,
      }),
    }));
  });

  it('replays a completed quick sale by operationId', async () => {
    idempotency.claim.mockResolvedValueOnce({
      replay: true,
      resultRef: JSON.stringify({ documentId: 'doc-1', grandTotal: 116 }),
    });

    const result = await service.execute(makeInput({ operationId: 'op-1' }));

    expect(result).toEqual({ documentId: 'doc-1', grandTotal: 116 });
    expect(prisma.document.create).not.toHaveBeenCalled();
    expect(idempotency.claim).toHaveBeenCalledWith(expect.objectContaining({
      operationType: 'pos.quick_sale',
      operationId: 'op-1',
    }));
  });

  it('rejects a sale when there is no open register session', async () => {
    posRepo.findOpenSession.mockResolvedValue(null);

    await expect(service.execute(makeInput())).rejects.toThrow(BadRequestException);
    expect(prisma.salesOrder.create).not.toHaveBeenCalled();
  });

  it('invoices in the base currency while pricing the catalog in the reference currency', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ unitPrice: 2.5, tax: { rate: 0, isActive: true, type: 'IVA' } }),
    ]);
    currencyConfig.resolveReferenceCurrency.mockResolvedValueOnce({
      baseCurrency: 'VES',
      currency: 'USD',
      source: 'tenant',
    });

    const result = await service.execute(
      makeInput({
        subtotal: 100,
        taxAmount: 0,
        total: 100,
        currency: 'VES',
        paymentAllocations: [
          { method: 'cash', amount: 100, currency: 'VES', exchangeRate: 1 },
        ],
      }),
    );

    expect(result.total).toBe(100);
    expect(rates.convert).toHaveBeenCalledWith(expect.objectContaining({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      amount: 1,
    }));
    expect(prisma.document.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currency: 'VES',
          lines: {
            create: [
              expect.objectContaining({ unitPrice: 100, lineTotal: 100 }),
            ],
          },
        }),
      }),
    );
  });

  it('accepts payment in the reference currency for an invoice issued in base currency', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ unitPrice: 2.5, tax: { rate: 0, isActive: true, type: 'IVA' } }),
    ]);
    currencyConfig.resolveReferenceCurrency.mockResolvedValueOnce({
      baseCurrency: 'VES',
      currency: 'USD',
      source: 'tenant',
    });

    const result = await service.execute(
      makeInput({
        subtotal: 100,
        taxAmount: 0,
        total: 100,
        currency: 'VES',
        paymentAllocations: [
          { method: 'cash', amount: 2.5, currency: 'USD', exchangeRate: 1 },
        ],
      }),
    );

    expect(rates.resolve).toHaveBeenCalledWith(expect.objectContaining({
      currency: 'USD',
      documentCurrency: 'VES',
    }));
    expect(result.paid).toBe(100);
    expect(result.change).toBe(0);
    expect(prisma.document.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currency: 'VES', grandTotal: 100 }),
      }),
    );
  });

  it('accepts a mixed card and cash payment', async () => {
    const result = await service.execute(
      makeInput({
        paymentAllocations: [
          { method: 'card', amount: 100, currency: 'VED', exchangeRate: 1 },
          { method: 'cash', amount: 16, currency: 'VED', exchangeRate: 1 },
        ],
      }),
    );

    expect(result.paid).toBe(116);
    expect(result.change).toBe(0);
    expect(prisma.cashRegister.update).toHaveBeenCalledWith({
      where: { id: 'register-1' },
      data: { balance: { increment: 16 } },
    });
    expect(paymentLines.record).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: 'sales_order',
        cashSessionId: 'session-1',
        lines: expect.arrayContaining([
          expect.objectContaining({ destinationType: 'BANK_ACCOUNT', amount: 100 }),
          expect.objectContaining({ destinationType: 'CASH_DRAWER', amount: 16 }),
        ]),
      }),
    );
    expect(cashBalances.adjust).toHaveBeenCalledWith(
      expect.objectContaining({ registerId: 'register-1', currency: 'VES', delta: 16 }),
    );
  });

  it('only adds the cash portion net of change to the register balance', async () => {
    await service.execute(
      makeInput({
        paymentAllocations: [
          { method: 'transfer', amount: 100, currency: 'VED', exchangeRate: 1 },
          { method: 'cash', amount: 20, currency: 'VED', exchangeRate: 1 },
        ],
      }),
    );

    expect(prisma.cashRegister.update).toHaveBeenCalledWith({
      where: { id: 'register-1' },
      data: { balance: { increment: 16 } },
    });
  });

  it('returns change when cash exceeds the total', async () => {
    const result = await service.execute(
      makeInput({
        paymentAllocations: [
          { method: 'cash', amount: 120, currency: 'VED', exchangeRate: 1 },
        ],
      }),
    );

    expect(result.change).toBe(4);
    expect(result.paid).toBe(120);
    expect(prisma.cashRegister.update).toHaveBeenCalledWith({
      where: { id: 'register-1' },
      data: { balance: { increment: 116 } },
    });
    expect(prisma.cashMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 'out', amount: 4 }) }),
    );
  });

  it('entrega el vuelto en otra moneda usando la tasa aplicada', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct({ unitPrice: 15, tax: { rate: 0, isActive: true, type: 'IVA' } })]);
    currencyConfig.resolveReferenceCurrency.mockResolvedValueOnce({
      baseCurrency: 'VES',
      currency: 'USD',
      source: 'tenant',
    });

    const result = await service.execute(
      makeInput({
        subtotal: 600,
        taxAmount: 0,
        total: 600,
        currency: 'VES',
        changeCurrency: 'USD',
        paymentAllocations: [
          { method: 'cash', amount: 800, currency: 'VES', exchangeRate: 1 },
        ],
      }),
    );

    expect(result.change).toBe(200);
    expect(result.changeCurrency).toBe('USD');
    expect(result.changeAmount).toBe(5);
    expect(rates.convert).toHaveBeenCalledWith(expect.objectContaining({
      fromCurrency: 'VES',
      toCurrency: 'USD',
      amount: 200,
    }));
    expect(cashBalances.adjust).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'VES', delta: 800 }),
    );
    expect(cashBalances.adjust).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'USD', delta: -5 }),
    );
    expect(paymentLines.record).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({
            lineType: 'CHANGE',
            currency: 'USD',
            amount: 5,
            exchangeRate: 40,
            baseAmount: 200,
          }),
        ]),
      }),
    );
    expect(prisma.cashMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'out', amount: 5, currency: 'USD' }),
      }),
    );
  });

  it('registra el IGTF del pago en divisa sin incluirlo en la base imponible', async () => {
    rates.resolve.mockImplementationOnce(async ({ amount, documentCurrency }: {
      amount: number; documentCurrency: string;
    }) => ({
      exchangeRate: 40,
      currencyRateId: 'rate-usd-ves',
      baseAmount: round2(amount * 40),
      appliedDocumentAmount: amount,
      baseCurrency: 'VES',
      documentToBaseRate: documentCurrency === 'USD' ? 40 : 1,
      igtfRate: 0.03,
      igtfAmount: round2(amount * 0.03),
      igtfBaseAmount: round2(amount * 0.03 * 40),
    }));

    await service.execute(
      makeInput({
        subtotal: 116,
        taxAmount: 0,
        total: 116,
        currency: 'USD',
        paymentAllocations: [{ method: 'card', amount: 116, currency: 'USD' }],
      }),
    );

    expect(paymentLines.record).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({ igtfAmount: 3.48, igtfBaseAmount: 139.2 }),
        ]),
      }),
    );
  });

  it('stores the original amount and the base amount for foreign currency payments', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct({ unitPrice: 400, tax: { rate: 0, isActive: true, type: 'IVA' } })]);

    await service.execute(
      makeInput({
        total: 400,
        paymentAllocations: [
          { method: 'card', amount: 10, currency: 'USD', exchangeRate: 40 },
        ],
      }),
    );

    expect(prisma.cashMovement.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          amount: 10,
          currency: 'USD',
          exchangeRate: 40,
          baseAmount: 400,
        }),
      ],
    });
    expect(prisma.cashRegister.update).not.toHaveBeenCalled();
  });

  it('registers one 50 USD mixed payment with three currencies, destinations and frozen rates', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct({ unitPrice: 50, tax: { rate: 0, isActive: true, type: 'IVA' } })]);
    rates.resolve.mockImplementation(async ({ amount, currency, documentCurrency }: {
      amount: number; currency: string; documentCurrency: string;
    }) => {
      if (currency === 'USD') {
        return {
          exchangeRate: 54.5, currencyRateId: 'rate-usd-ves', baseAmount: round2(amount * 54.5),
          appliedDocumentAmount: amount, baseCurrency: 'VES', rateReason: undefined,
        };
      }
      return {
        exchangeRate: 1, currencyRateId: null, baseAmount: amount,
        appliedDocumentAmount: round2(amount / 54.5), baseCurrency: 'VES', rateReason: 'Tasa del banco',
      };
    });

    const result = await service.execute(
      makeInput({
        total: 50,
        currency: 'USD',
        paymentAllocations: [
          { method: 'cash', amount: 20, currency: 'USD', exchangeRate: 54.5 },
          { method: 'mobile_payment', amount: 545, currency: 'VES', exchangeRate: 1, rateReason: 'Tasa del banco' },
          { method: 'digital', amount: 20, currency: 'USD', exchangeRate: 54.5 },
        ],
      }),
    );

    expect(result.paid).toBe(50);
    expect(result.change).toBe(0);
    expect(prisma.cashMovement.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          amount: 20, currency: 'USD', exchangeRate: 54.5, baseAmount: 1090,
          appliedDocumentAmount: 20, destinationType: 'CASH_DRAWER', destinationId: 'register-1',
          currencyRateId: 'rate-usd-ves',
        }),
        expect.objectContaining({
          amount: 545, currency: 'VES', exchangeRate: 1, baseAmount: 545,
          appliedDocumentAmount: 10, destinationType: 'BANK_ACCOUNT', destinationId: 'bank-1',
        }),
        expect.objectContaining({
          amount: 20, currency: 'USD', exchangeRate: 54.5, baseAmount: 1090,
          appliedDocumentAmount: 20, destinationType: 'WALLET', destinationId: 'wallet-1',
        }),
      ],
    });
    expect(prisma.bankMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          bankAccountId: 'bank-1', amount: 545, currency: 'VES', accountAmount: 545,
          paymentMethod: 'mobile_payment',
        }),
      }),
    );
    expect(prisma.walletMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          walletId: 'wallet-1', amount: 20, currency: 'USD', paymentMethod: 'digital',
        }),
      }),
    );
    expect(prisma.cashRegister.update).toHaveBeenCalledWith({
      where: { id: 'register-1' },
      data: { balance: { increment: 1090 } },
    });
  });

  it('passes the destination resolver the method, currency and register', async () => {
    await service.execute(
      makeInput({
        paymentAllocations: [
          { method: 'mobile_payment', amount: 116, currency: 'VES', exchangeRate: 1, destinationId: 'banesco-ves' },
        ],
      }),
    );

    expect(destinations.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'mobile_payment', currency: 'VES', cashRegisterId: 'register-1', destinationId: 'banesco-ves',
      }),
    );
  });

  it('rejects a non-cash payment that exceeds the total', async () => {
    await expect(
      service.execute(
        makeInput({
          paymentAllocations: [
            { method: 'card', amount: 120, currency: 'VED', exchangeRate: 1 },
          ],
        }),
      ),
    ).rejects.toThrow('Solo el efectivo puede exceder el total');
    expect(prisma.salesOrder.create).not.toHaveBeenCalled();
  });

  it('rejects a payment that does not cover the total', async () => {
    await expect(
      service.execute(
        makeInput({
          paymentAllocations: [
            { method: 'cash', amount: 100, currency: 'VED', exchangeRate: 1 },
          ],
        }),
      ),
    ).rejects.toThrow('El pago no cubre el total de la venta');
  });

  it('rejects unknown payment methods', async () => {
    await expect(
      service.execute(
        makeInput({
          paymentAllocations: [
            { method: 'bitcoin', amount: 116, currency: 'VED', exchangeRate: 1 },
          ],
        }),
      ),
    ).rejects.toThrow('Método de pago no válido');
  });

  it('rejects rows with a zero amount or rate', async () => {
    await expect(
      service.execute(
        makeInput({
          paymentAllocations: [
            { method: 'cash', amount: 0, currency: 'VED', exchangeRate: 1 },
          ],
        }),
      ),
    ).rejects.toThrow('Cada pago debe tener un monto mayor a 0');

    await expect(
      service.execute(
        makeInput({
          paymentAllocations: [
            { method: 'cash', amount: 116, currency: 'VED', exchangeRate: 0 },
          ],
        }),
      ),
    ).rejects.toThrow('Cada pago debe tener una tasa de cambio mayor a 0');
  });

  it('creates a walk-in customer when no client is selected', async () => {
    await service.execute(makeInput({ clientId: undefined }));

    expect(prisma.client.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_documentId: { tenantId: 'tenant-1', documentId: 'CONSUMIDOR-FINAL' },
        },
      }),
    );
    expect(prisma.salesOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ clientId: 'walk-in-1' }),
      }),
    );
  });

  it('does not create a walk-in customer when a valid client is provided', async () => {
    await service.execute(makeInput());

    expect(prisma.client.upsert).not.toHaveBeenCalled();
    expect(prisma.salesOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ clientId: CLIENT_ID }),
      }),
    );
  });

  it('treats a non-UUID client as a walk-in customer', async () => {
    await service.execute(makeInput({ clientId: 'default-client' }));

    expect(prisma.client.upsert).toHaveBeenCalled();
    expect(prisma.salesOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ clientId: 'walk-in-1' }),
      }),
    );
  });

  it('deducts stock for every sold item', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct({ tax: { rate: 0, isActive: true, type: 'IVA' } })]);

    await service.execute(
      makeInput({
        subtotal: 300,
        taxAmount: 0,
        total: 300,
        paymentAllocations: [{ method: 'cash', amount: 300, currency: 'VED', exchangeRate: 1 }],
        items: [{ productId: 'product-1', warehouseId: 'warehouse-1', quantity: 3, unitPrice: 100 }],
      }),
    );

    expect(prisma.stock.update).toHaveBeenCalledWith({
      where: { productId_warehouseId: { productId: 'product-1', warehouseId: 'warehouse-1' } },
      data: { quantity: { decrement: 3 } },
    });
    expect(prisma.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'product-1',
        warehouseId: 'warehouse-1',
        type: 'out',
        quantity: 3,
        referenceType: 'sales_order',
        referenceId: 'order-1',
      }),
    });
  });

  it('does not touch stock for service products', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ inventoryBehavior: 'SERVICE', isService: true }),
    ]);

    await service.execute(makeInput());

    expect(prisma.stock.findUnique).not.toHaveBeenCalled();
    expect(prisma.stock.update).not.toHaveBeenCalled();
    expect(prisma.stockMovement.create).not.toHaveBeenCalled();
  });

  it('decrements only available stock for elaborated products and allows a zero balance', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ inventoryBehavior: 'ELABORATED', tax: { rate: 0, isActive: true, type: 'IVA' } }),
    ]);
    prisma.stock.findUnique
      .mockResolvedValueOnce({ quantity: 2, committedQuantity: 0 })
      .mockResolvedValueOnce({ quantity: 0 });

    await service.execute(
      makeInput({
        subtotal: 500,
        taxAmount: 0,
        total: 500,
        paymentAllocations: [{ method: 'cash', amount: 500, currency: 'VED', exchangeRate: 1 }],
        items: [{ productId: 'product-1', warehouseId: 'warehouse-1', quantity: 5, unitPrice: 100 }],
      }),
    );

    expect(prisma.stock.findUnique).toHaveBeenCalledTimes(2);
    expect(prisma.stock.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { quantity: { decrement: 2 } },
    }));
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ quantity: 2 }),
    }));
  });

  it('allows resale without stock when blockOnNoStock is false', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ blockOnNoStock: false }),
    ]);
    prisma.stock.findUnique.mockResolvedValue({ quantity: 0 });

    await expect(service.execute(makeInput())).resolves.toBeDefined();
    expect(prisma.stock.update).not.toHaveBeenCalled();
    expect(prisma.stockMovement.create).not.toHaveBeenCalled();
  });

  it('sells an input product configured for sale with the SALE_INPUT kardex reason', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ inventoryBehavior: 'INPUT', isSellable: true }),
    ]);
    prisma.stock.findUnique.mockResolvedValue({ quantity: 5, committedQuantity: 0 });

    await expect(service.execute(makeInput())).resolves.toBeDefined();
    expect(prisma.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ reason: 'SALE_INPUT', referenceType: 'sales_order' }),
    });
  });

  it('uses the active sales price list when invoicing', async () => {
    priceLists.resolvePrice.mockResolvedValueOnce({
      unitPrice: 80, unitPriceSnapshot: 80, priceListId: 'list-1',
      priceCurrency: 'VED', exchangeRate: 1, rateSource: 'SAME_CURRENCY',
    });

    await service.execute(makeInput({ priceListId: 'list-1' }));

    expect(priceLists.resolvePrice).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant-1', productId: 'product-1', quantity: 1, priceListId: 'list-1',
    }));
    expect(prisma.document.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        lines: { create: expect.arrayContaining([expect.objectContaining({ unitPrice: 80 })]) },
      }),
    }));
  });

  it('uses the hourly rate as the unit price and keeps hours as quantity', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ pricingMode: 'POR_HORA', rate: 50, tax: { rate: 0, isActive: true, type: 'IVA' } }),
    ]);

    await service.execute(makeInput({ items: [{ productId: 'product-1', warehouseId: 'warehouse-1', quantity: 2, unitPrice: 0 }] }));

    expect(prisma.document.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        lines: { create: expect.arrayContaining([expect.objectContaining({ quantity: 2, unitPrice: 50 })]) },
      }),
    }));
  });

  it('rejects sale-only consumption inputs', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ inventoryBehavior: 'INPUT', isSellable: false }),
    ]);

    await expect(service.execute(makeInput())).rejects.toThrow('Input products configured only for consumption cannot be sold');
    expect(prisma.stock.update).not.toHaveBeenCalled();
  });

  it('rejects the sale when stock is insufficient', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct()]);
    prisma.stock.findUnique.mockResolvedValue({ quantity: 0 });

    await expect(service.execute(makeInput())).rejects.toThrow('Stock insuficiente');
    expect(prisma.stock.update).not.toHaveBeenCalled();
  });

  it('rejects the sale when physical stock is reserved by another operation', async () => {
    prisma.product.findMany.mockResolvedValueOnce([catalogProduct()]);
    prisma.stock.findUnique.mockResolvedValue({ quantity: 10, committedQuantity: 9 });

    await expect(service.execute(
      makeInput({
        subtotal: 200,
        taxAmount: 32,
        total: 232,
        paymentAllocations: [{ method: 'cash', amount: 232, currency: 'VED', exchangeRate: 1 }],
        items: [{ productId: 'product-1', warehouseId: 'warehouse-1', quantity: 2, unitPrice: 100 }],
      }),
    )).rejects.toThrow('Stock insuficiente');
    expect(prisma.stock.update).not.toHaveBeenCalled();
  });

  it('rejects an oversell when a concurrent sale wins the conditional decrement', async () => {
    prisma.stock.updateMany = jest.fn().mockResolvedValue({ count: 0 });
    await expect(service.execute(makeInput())).rejects.toThrow('Stock insuficiente');
    expect(prisma.stockMovement.create).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('persists a sales document, its lines and the invoice inside the sale transaction', async () => {
    await service.execute(makeInput());

    expect(prisma.document.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: expect.any(String),
          tenantId: 'tenant-1',
          documentType: 'sales_invoice',
          status: 'posted',
          documentNumber: expect.stringMatching(/^INV-\d{8}-000001$/),
          subtotal: 100,
          taxTotal: 16,
          grandTotal: 116,
          lines: {
            create: [
              expect.objectContaining({
                productId: 'product-1',
                warehouseId: 'warehouse-1',
                description: 'Producto 1',
                quantity: 1,
                 unitPrice: 100,
                taxRate: 16,
                taxLiability: 'GRAVADO',
                taxAmount: 16,
                lineTotal: 116,
              }),
            ],
          },
        }),
      }),
    );
    expect(prisma.document.create.mock.calls[0][0].data.lines.create[0]).not.toHaveProperty('liability');
    expect(prisma.document.create.mock.calls[0][0].data.lines.create[0]).not.toHaveProperty('exemptBase');
    expect(prisma.document.create.mock.calls[0][0].data.lines.create[0]).not.toHaveProperty('nonTaxableBase');
    expect(prisma.salesInvoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          documentId: expect.any(String),
          clientId: CLIENT_ID,
          status: 'paid',
          subtotal: 100,
          taxAmount: 16,
          total: 116,
          currency: 'VES',
        }),
      }),
    );
    expect(prisma.salesInvoice.create.mock.calls[0][0].data.documentId).toBe(
      prisma.document.create.mock.calls[0][0].data.id,
    );
  });

  it('resolves prices and taxes from the catalog instead of trusting client totals', async () => {
    await service.execute(
      makeInput({
        subtotal: 1,
        taxAmount: 0,
        total: 1,
        paymentAllocations: [{ method: 'cash', amount: 116, currency: 'VED', exchangeRate: 1 }],
      }),
    );

    expect(prisma.document.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ subtotal: 100, taxTotal: 16, grandTotal: 116 }),
    );
    expect(prisma.salesInvoice.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ subtotal: 100, taxAmount: 16, total: 116 }),
    );
  });

  it('allows a service line without a warehouse and leaves it out of stock movements', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct({ inventoryBehavior: 'SERVICE', isService: true }),
    ]);

    await service.execute(
      makeInput({
        items: [{ productId: 'product-1', quantity: 1, unitPrice: 100 } as any],
      }),
    );

    expect(prisma.document.create.mock.calls[0][0].data.lines.create[0]).toEqual(
      expect.objectContaining({ warehouseId: null, taxRate: 16, lineTotal: 116 }),
    );
    expect(prisma.stock.findUnique).not.toHaveBeenCalled();
    expect(prisma.stockMovement.create).not.toHaveBeenCalled();
  });

  it('writes one invoice line per catalog item in a mixed cart', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      catalogProduct(),
      catalogProduct({
        id: 'product-2',
        name: 'Servicio',
        sku: 'SERV-1',
        inventoryBehavior: 'SERVICE',
        isService: true,
        unitPrice: 50,
        tax: { rate: 0, isActive: true, type: 'IVA' },
      }),
    ]);

    await service.execute(
      makeInput({
        subtotal: 150,
        taxAmount: 16,
        total: 166,
        paymentAllocations: [{ method: 'cash', amount: 166, currency: 'VED', exchangeRate: 1 }],
        items: [
          { productId: 'product-1', warehouseId: 'warehouse-1', quantity: 1, unitPrice: 100 },
          { productId: 'product-2', quantity: 1, unitPrice: 50 } as any,
        ],
      }),
    );

    expect(prisma.document.create.mock.calls[0][0].data.lines.create).toHaveLength(2);
    expect(prisma.document.create.mock.calls[0][0].data.lines.create[1]).toEqual(
      expect.objectContaining({ productId: 'product-2', warehouseId: null, unitPrice: 50, taxRate: 0 }),
    );
    expect(prisma.salesInvoice.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ subtotal: 150, taxAmount: 16, total: 166 }),
    );
  });

  it('returns the sale total, paid amount and change', async () => {
    const result = await service.execute(makeInput());

    expect(result).toEqual(
      expect.objectContaining({
        orderId: 'order-1',
        sessionId: 'session-1',
        status: 'approved',
        total: 116,
        paid: 116,
        change: 0,
      }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'document.created',
      expect.objectContaining({
        metadata: expect.objectContaining({ clientId: CLIENT_ID }),
      }),
    );
  });
});
