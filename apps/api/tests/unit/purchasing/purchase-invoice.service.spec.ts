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

const buildHarness = () => {
  const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
  const repo = {
    findOrderById: jest.fn().mockResolvedValue({ id: 'po-1', tenantId: 'tenant-1', vendorId: 'vendor-1', status: 'received' }),
    findInvoiceById: jest.fn(),
    findInvoiceLines: jest.fn().mockResolvedValue([]),
    createInvoice: jest.fn().mockImplementation(async (data: any) => buildInvoice({ id: 'invoice-1', ...data })),
    findInvoicesByTenant: jest.fn(),
    findOrderLines: jest.fn().mockResolvedValue([]),
    markOrderInvoiced: jest.fn(),
    markOrderClosed: jest.fn(),
    hasOpenInvoicesForOrder: jest.fn().mockResolvedValue(false),
    transitionInvoiceStatus: jest.fn().mockImplementation(async (_id: string, _tenant: string, _expected: string, status: string) =>
      buildInvoice({ status })),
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
  const cashMovements = { registerPurchaseInvoiceOutflow: jest.fn() };
  const audit = { log: jest.fn() };
  const service = new PurchaseInvoiceService(
    repo as any,
    createDocument as any,
    prisma as any,
    fx as any,
    match as any,
    cashMovements as any,
    audit as any,
  );
  return { service, repo, prisma, createDocument, fx, match, cashMovements, audit, tx };
};

const createInput = {
  purchaseOrderId: 'po-1',
  invoiceNumber: 'FAC-001',
  issueDate: '2026-11-19',
  currency: 'VES',
  subtotal: 862,
  taxAmount: 138,
  total: 1000,
  lines: [{
    documentLineId: 'line-1',
    quantity: 1,
    unitPrice: 862,
    lineTotal: 1000,
    taxes: [{ taxType: 'IVA_DEBIT', baseImponible: 862, percentage: 16, amount: 138 }],
  }],
};

describe('PurchaseInvoiceService', () => {
  it('creates a pending invoice and marks the purchase order as invoiced', async () => {
    const { service, repo } = buildHarness();
    const result = await service.create(createInput, actor);

    expect(result.status).toBe('pending');
    expect(repo.createInvoice).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant-1',
      purchaseOrderId: 'po-1',
      status: 'pending',
      matchStatus: 'matched',
      creditFiscalAmount: 138,
    }));
    expect(repo.markOrderInvoiced).toHaveBeenCalledWith('po-1', 'tenant-1', expect.anything());
    expect(repo.appendOutboxEvent).toHaveBeenCalledWith(expect.objectContaining({
      eventType: 'purchase.invoice.created',
    }), expect.anything());
  });

  it('approves a matched invoice and records an audit entry', async () => {
    const { service, repo, audit } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(buildInvoice({ status: 'pending', matchStatus: 'blocked' }));

    const result = await service.approve('invoice-1', actor);

    expect(result.status).toBe('matched');
    expect(repo.transitionInvoiceStatus).toHaveBeenCalledWith(
      'invoice-1', 'tenant-1', 'pending', 'matched', expect.objectContaining({ matchStatus: 'matched' }), expect.anything(),
    );
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'PURCHASE_INVOICE_MATCH' }));
  });

  it('records a partial payment through the cash movement service', async () => {
    const { service, repo, cashMovements, audit, tx } = buildHarness();
    repo.findInvoiceById
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(buildInvoice({ status: 'matched' }))
      .mockResolvedValueOnce(buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }));
    repo.transitionInvoiceStatus.mockResolvedValue(buildInvoice({ status: 'partially_paid', paidAmount: 400, balance: 600 }));
    cashMovements.registerPurchaseInvoiceOutflow.mockImplementation(async (_data: any, finalize: any) => finalize(tx));

    const result = await service.recordPayment('invoice-1', {
      cashRegisterId: 'register-1',
      amount: 400,
      currency: 'VES',
      paymentReference: 'PAY-1',
    }, actor);

    expect(cashMovements.registerPurchaseInvoiceOutflow).toHaveBeenCalledWith(expect.objectContaining({
      invoiceId: 'invoice-1',
      amount: 400,
      paymentReference: 'PAY-1',
    }), expect.any(Function));
    expect(repo.transitionInvoiceStatus).toHaveBeenCalledWith(
      'invoice-1', 'tenant-1', 'matched', 'partially_paid', expect.objectContaining({ paidAmount: 400 }), expect.anything(),
    );
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'PURCHASE_INVOICE_PAYMENT' }));
    expect(result.status).toBe('partially_paid');
  });

  it('closes a paid invoice and closes the purchase order when no invoices remain open', async () => {
    const { service, repo } = buildHarness();
    repo.findInvoiceById.mockResolvedValue(buildInvoice({ status: 'paid', paidAmount: 1000, balance: 0 }));
    repo.transitionInvoiceStatus.mockResolvedValue(buildInvoice({ status: 'closed' }));

    const result = await service.close('invoice-1', actor);

    expect(result.status).toBe('closed');
    expect(repo.hasOpenInvoicesForOrder).toHaveBeenCalledWith('tenant-1', 'po-1');
    expect(repo.markOrderClosed).toHaveBeenCalledWith('po-1', 'tenant-1', expect.anything());
  });
});
