import { PurchaseInvoiceService } from '../../../src/modules/purchasing/application/purchase-invoice.service';

const actor = {
  tenantId: 'tenant-1',
  userId: 'user-1',
  permissions: [],
};

const buildInvoice = (overrides: Record<string, unknown> = {}) => ({
  id: 'invoice-1',
  tenantId: 'tenant-1',
  documentId: 'doc-invoice-1',
  purchaseOrderId: 'po-1',
  vendorId: 'vendor-1',
  status: 'pending',
  invoiceNumber: 'FAC-001',
  controlNumber: null,
  issueDate: new Date('2026-11-19T00:00:00.000Z'),
  dueDate: null,
  currency: 'VES',
  exchangeRate: 1,
  baseCurrency: 'VES',
  subtotal: 862,
  taxAmount: 138,
  discountAmount: 0,
  withholdingAmount: 0,
  creditFiscalAmount: 138,
  total: 1000,
  paidAmount: 0,
  creditedAmount: 0,
  balance: 1000,
  supplierTaxIdValue: null,
  supplierTaxIdCountry: null,
  supplierTaxIdType: null,
  supplierFiscalCondition: null,
  paymentTerms: null,
  matchStatus: 'matched',
  matchDetails: {},
  notes: null,
  approvedAt: null,
  paidAt: null,
  closedAt: null,
  createdById: 'user-1',
  updatedById: 'user-1',
  createdAt: new Date('2026-11-19T00:00:00.000Z'),
  updatedAt: new Date('2026-11-19T00:00:00.000Z'),
  deletedAt: null,
  lines: [],
  ...overrides,
});

const buildHarness = (
  paymentServices: {
    rates?: any;
    supplierPolicies?: any;
    currencies?: any;
  } = {},
) => {
  const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
  const repo = {
    findOrderById: jest.fn().mockResolvedValue({
      id: 'po-1',
      tenantId: 'tenant-1',
      vendorId: 'vendor-1',
      status: 'received',
    }),
    findInvoiceById: jest.fn(),
    findInvoiceLines: jest.fn().mockResolvedValue([]),
    createInvoice: jest
      .fn()
      .mockImplementation(async (data: any) => buildInvoice({ id: 'invoice-1', ...data })),
    findInvoicesByTenant: jest.fn(),
    findOrderLines: jest.fn().mockResolvedValue([]),
    markOrderInvoiced: jest.fn(),
    markOrderClosed: jest.fn(),
    hasOpenInvoicesForOrder: jest.fn().mockResolvedValue(false),
    transitionInvoiceStatus: jest
      .fn()
      .mockImplementation(async (_id: string, _tenant: string, _expected: string, status: string) =>
        buildInvoice({ status }),
      ),
    appendOutboxEvent: jest.fn(),
  };
  const prisma = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
  const createDocument = { execute: jest.fn().mockResolvedValue({ id: 'doc-invoice-1' }) };
  const fx = {
    resolve: jest.fn().mockResolvedValue({
      baseCurrency: 'VES',
      exchangeRate: { toString: () => '1' },
    }),
  };
  const match = {
    evaluate: jest.fn().mockResolvedValue({
      matchStatus: 'matched',
      matchDetails: { tolerancePct: 1, variances: [] },
      creditFiscalAmount: 138,
      variances: [],
      lines: [],
    }),
  };
  const cashMovements = {
    registerPurchaseInvoiceOutflow: jest.fn(),
    registerPurchaseInvoiceBankOutflow: jest.fn(),
  };
  const paymentLines = { record: jest.fn().mockResolvedValue(1) };
  const audit = { log: jest.fn() };
  const idempotency = {
    claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
    complete: jest.fn().mockResolvedValue(undefined),
  };
  const service = new PurchaseInvoiceService(
    repo as any,
    createDocument as any,
    prisma as any,
    fx as any,
    match as any,
    cashMovements as any,
    paymentLines as any,
    audit as any,
    paymentServices.rates,
    paymentServices.supplierPolicies,
    paymentServices.currencies,
    idempotency as any,
  );
  return {
    service,
    repo,
    prisma,
    createDocument,
    fx,
    match,
    cashMovements,
    paymentLines,
    audit,
    idempotency,
    tx,
  };
};

const createInput = {
  purchaseOrderId: 'po-1',
  invoiceNumber: 'FAC-001',
  issueDate: '2026-11-19',
  currency: 'VES',
  subtotal: 862,
  taxAmount: 138,
  total: 1000,
  lines: [
    {
      documentLineId: 'line-1',
      quantity: 1,
      unitPrice: 862,
      lineTotal: 1000,
      taxes: [{ taxType: 'IVA_DEBIT', baseImponible: 862, percentage: 16, amount: 138 }],
    },
  ],
};

describe('PurchaseInvoiceService', () => {
  it('creates a pending invoice without prematurely marking the purchase order as invoiced', async () => {
    const { service, repo } = buildHarness();
    const result = await service.create(createInput, actor);

    expect(result.status).toBe('pending');
    expect(repo.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        purchaseOrderId: 'po-1',
        status: 'pending',
        matchStatus: 'matched',
        creditFiscalAmount: 138,
      }),
    );
    expect(repo.markOrderInvoiced).not.toHaveBeenCalled();
    expect(repo.appendOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'purchase.invoice.created',
      }),
      expect.anything(),
    );
  });

  it('records the operationId and replays a completed purchase invoice', async () => {
    const { service, repo, createDocument, idempotency } = buildHarness();
    await service.create({ ...createInput, operationId: 'op-1' }, actor);

    expect(idempotency.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        operationType: 'purchase_invoice.create',
        operationId: 'op-1',
      }),
    );
    expect(idempotency.complete).toHaveBeenCalledWith(expect.any(Object), 'invoice-1');

    idempotency.claim.mockResolvedValueOnce({ replay: true, resultRef: 'invoice-1' });
    repo.findInvoiceById.mockResolvedValueOnce(buildInvoice());
    const replayed = await service.create({ ...createInput, operationId: 'op-1' }, actor);

    expect(replayed.id).toBe('invoice-1');
    expect(createDocument.execute).toHaveBeenCalledTimes(1);
  });

  it('rejects manual rates on supplier invoices', async () => {
    const { service, repo } = buildHarness();

    await expect(service.create({ ...createInput, manualRate: 40 } as any, actor)).rejects.toThrow(
      'manualRate is not allowed on supplier invoices',
    );
    expect(repo.createInvoice).not.toHaveBeenCalled();
  });

  it('derives canonical taxRate from explicit IVA taxes for the document and invoice line', async () => {
    const { service, createDocument, repo } = buildHarness();

    await service.create(
      {
        ...createInput,
        lines: [{ ...createInput.lines[0], taxRate: 19 }],
      },
      actor,
    );

    expect(createDocument.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            taxRate: 16,
            taxes: [expect.objectContaining({ taxType: 'IVA_DEBIT', percentage: 16 })],
          }),
        ],
      }),
      expect.anything(),
    );
    expect(repo.createInvoice.mock.calls[0][0].lines[0].taxRate).toBe(16);
  });

  it('links invoice lines to their created invoice documentLine and preserves purchaseOrderLineId', async () => {
    const { service, createDocument, repo } = buildHarness();
    createDocument.execute.mockResolvedValueOnce({
      id: 'doc-invoice-1',
      lines: [{ id: 'inv-doc-line-1', lineNumber: 1 }],
    });
    repo.findOrderLines.mockResolvedValueOnce([{ lineId: 'line-1', description: 'Tubo PVC' }]);

    await service.create(createInput, actor);

    expect(repo.createInvoice.mock.calls[0][0].lines[0]).toMatchObject({
      documentLineId: 'inv-doc-line-1',
      purchaseOrderLineId: 'line-1',
    });
  });

  it('approves a pending invoice using purchaseOrderLineId when documentLineId is the invoice document line', async () => {
    const { service, repo, match } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(
      buildInvoice({ status: 'pending', matchStatus: 'blocked' }),
    );
    repo.findInvoiceLines.mockResolvedValue([
      {
        id: 'pil-1',
        tenantId: 'tenant-1',
        invoiceId: 'invoice-1',
        documentLineId: 'inv-doc-line-1',
        purchaseOrderLineId: 'line-1',
        lineNumber: 1,
        description: 'Tubo PVC',
        quantity: 1,
        unitPrice: 862,
        taxRate: 16,
        discountRate: null,
        discountAmount: 0,
        lineTotal: 1000,
        matchedQuantity: 1,
        productId: 'prod-1',
        warehouseId: 'wh-1',
        unitOfMeasure: 'm',
        note: null,
        taxes: [],
      },
    ]);

    await service.approve('invoice-1', actor);

    expect(match.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            documentLineId: 'line-1',
            purchaseOrderLineId: 'line-1',
          }),
        ],
      }),
    );
  });

  it('approves a matched invoice and records an audit entry', async () => {
    const { service, repo, audit } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(
      buildInvoice({ status: 'pending', matchStatus: 'blocked' }),
    );

    const result = await service.approve('invoice-1', actor);

    expect(result.status).toBe('matched');
    expect(repo.markOrderInvoiced).toHaveBeenCalledWith('po-1', 'tenant-1', expect.anything());
    expect(repo.transitionInvoiceStatus).toHaveBeenCalledWith(
      'invoice-1',
      'tenant-1',
      'pending',
      'matched',
      expect.objectContaining({ matchStatus: 'matched' }),
      expect.anything(),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PURCHASE_INVOICE_MATCH' }),
    );
  });

  it('records a partial payment through the cash movement service', async () => {
    const { service, repo, cashMovements, audit, tx } = buildHarness();
    repo.findInvoiceById
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(
        buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }),
      );
    repo.transitionInvoiceStatus.mockResolvedValue(
      buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }),
    );
    cashMovements.registerPurchaseInvoiceOutflow.mockImplementation(
      async (_data: any, finalize: any) => finalize(tx),
    );

    const result = await service.recordPayment(
      'invoice-1',
      {
        cashRegisterId: 'register-1',
        amount: 400,
        currency: 'VES',
        paymentReference: 'PAY-1',
        paymentMethod: 'transfer',
      },
      actor,
    );

    expect(cashMovements.registerPurchaseInvoiceOutflow).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: 'invoice-1',
        amount: 400,
        paymentReference: 'PAY-1',
        paymentMethod: 'transfer',
      }),
      expect.any(Function),
    );
    expect(repo.transitionInvoiceStatus).toHaveBeenCalledWith(
      'invoice-1',
      'tenant-1',
      'matched',
      'partially_paid',
      expect.objectContaining({ paidAmount: 400 }),
      expect.anything(),
    );
    expect(repo.appendOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'purchase.invoice.payment-recorded',
        payload: expect.objectContaining({
          event: expect.objectContaining({
            paymentMethod: 'transfer',
            paymentReference: 'PAY-1',
          }),
        }),
      }),
      expect.anything(),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PURCHASE_INVOICE_PAYMENT' }),
    );
    expect(result.status).toBe('partially_paid');
  });

  it('records a bank-backed payment through the bank movement adapter', async () => {
    const { service, repo, cashMovements, tx } = buildHarness();
    repo.findInvoiceById
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(
        buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }),
      );
    repo.transitionInvoiceStatus.mockResolvedValue(
      buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }),
    );
    cashMovements.registerPurchaseInvoiceBankOutflow.mockImplementation(
      async (_data: any, finalize: any) => finalize(tx),
    );

    await service.recordPayment(
      'invoice-1',
      {
        bankAccountId: 'bank-1',
        amount: 400,
        currency: 'VES',
        paymentReference: 'PAY-BANK-1',
        paymentMethod: 'transfer',
      } as any,
      actor,
    );

    expect(cashMovements.registerPurchaseInvoiceBankOutflow).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: 'invoice-1',
        bankAccountId: 'bank-1',
        paymentMethod: 'transfer',
      }),
      expect.any(Function),
    );
    expect(cashMovements.registerPurchaseInvoiceOutflow).not.toHaveBeenCalled();
    expect(repo.appendOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          event: expect.objectContaining({
            bankAccountId: 'bank-1',
            paymentMethod: 'transfer',
          }),
        }),
      }),
      expect.anything(),
    );
  });

  it('uses the official rate at payment and records IGTF in the payment currency', async () => {
    const rates = {
      resolve: jest.fn().mockResolvedValue({
        exchangeRate: 45,
        currencyRateId: 'rate-eur-ves',
        baseAmount: 4500,
        appliedDocumentAmount: 0,
        baseCurrency: 'VES',
        documentToBaseRate: 40,
        igtfRate: 0.03,
        igtfAmount: 3,
        igtfBaseAmount: 135,
      }),
      convert: jest.fn(),
    };
    const supplierPolicies = {
      resolve: jest.fn().mockResolvedValue({
        currency: 'EUR',
        settlementMode: 'ALTERNATE_CURRENCY',
        rateBasis: 'OFFICIAL_AT_PAYMENT',
        appliesIgtf: true,
        requiresRateReason: false,
        isDefault: false,
      }),
    };
    const currencies = { assertCurrencyEnabled: jest.fn().mockResolvedValue('EUR') };
    const { service, repo, cashMovements, paymentLines, tx } = buildHarness({
      rates,
      supplierPolicies,
      currencies,
    });
    const invoice = buildInvoice({
      status: 'matched',
      currency: 'USD',
      baseCurrency: 'VES',
      exchangeRate: 40,
      total: 1000,
      balance: 1000,
    });
    repo.findInvoiceById
      .mockResolvedValueOnce(invoice)
      .mockResolvedValueOnce(invoice)
      .mockResolvedValueOnce(
        buildInvoice({
          ...invoice,
          status: 'partially_paid',
          paidAmount: 112.5,
          balance: 887.5,
        }),
      );
    repo.transitionInvoiceStatus.mockResolvedValue(
      buildInvoice({
        ...invoice,
        status: 'partially_paid',
        paidAmount: 112.5,
      }),
    );
    cashMovements.registerPurchaseInvoiceOutflow.mockImplementation(
      async (_data: any, finalize: any) => finalize(tx),
    );

    await service.recordPayment(
      'invoice-1',
      {
        cashRegisterId: 'register-1',
        amount: 100,
        currency: 'EUR',
        paymentReference: 'PAY-EUR-1',
        paymentMethod: 'transfer',
      },
      actor,
    );

    expect(rates.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'EUR',
        documentCurrency: 'USD',
      }),
    );
    expect(cashMovements.registerPurchaseInvoiceOutflow).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'EUR',
        resolvedRate: expect.objectContaining({
          currencyRateId: 'rate-eur-ves',
          igtfAmount: 3,
          igtfBaseAmount: 135,
          appliedDocumentAmount: 112.5,
        }),
      }),
      expect.any(Function),
    );
    expect(paymentLines.record).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            currency: 'EUR',
            currencyRateId: 'rate-eur-ves',
            igtfAmount: 3,
            igtfBaseAmount: 135,
            appliedDocumentAmount: 112.5,
          }),
        ],
      }),
    );
  });

  it('rejects payments with both a cash register and a bank account', async () => {
    const { service, repo, cashMovements } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(buildInvoice({ status: 'matched' }));

    await expect(
      service.recordPayment(
        'invoice-1',
        {
          cashRegisterId: 'cash-1',
          bankAccountId: 'bank-1',
          amount: 100,
          currency: 'VES',
          paymentReference: 'PAY-BOTH-1',
          paymentMethod: 'transfer',
        } as any,
        actor,
      ),
    ).rejects.toThrow(/exactly one/i);

    expect(cashMovements.registerPurchaseInvoiceOutflow).not.toHaveBeenCalled();
    expect(cashMovements.registerPurchaseInvoiceBankOutflow).not.toHaveBeenCalled();
  });

  it('closes a paid invoice and closes the purchase order when no invoices remain open', async () => {
    const { service, repo } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(
      buildInvoice({ status: 'paid', paidAmount: 1000, balance: 0 }),
    );
    repo.transitionInvoiceStatus.mockResolvedValue(buildInvoice({ status: 'closed' }));

    const result = await service.close('invoice-1', actor);

    expect(result.status).toBe('closed');
    expect(repo.hasOpenInvoicesForOrder).toHaveBeenCalledWith(
      'tenant-1',
      'po-1',
      expect.anything(),
    );
    expect(repo.markOrderClosed).toHaveBeenCalledWith('po-1', 'tenant-1', expect.anything());
  });
});
