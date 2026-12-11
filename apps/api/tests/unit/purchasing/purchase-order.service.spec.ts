import { PurchaseOrderService } from '../../../src/modules/purchasing/application/purchase-order.service';
import { IPurchasingRepository } from '../../../src/modules/purchasing/domain/purchasing.repository.interface';

describe('PurchaseOrderService', () => {
  let service: PurchaseOrderService;
  const mockRepo: IPurchasingRepository = {
    createOrder: jest.fn(),
    findOrdersByTenant: jest.fn(),
    findOrderById: jest.fn(),
    findVendorDeliveryDays: jest.fn(),
    updateOrderStatus: jest.fn(),
    updateOrder: jest.fn(),
    deleteOrder: jest.fn(),
    createReturn: jest.fn(),
    findReturnsByOrder: jest.fn(),
    findReturnsByTenant: jest.fn(),
    findReturnById: jest.fn(),
    updateReturnStatus: jest.fn(),
    deleteReturn: jest.fn(),
    findOrderLines: jest.fn(),
    updateLineReceivedQuantity: jest.fn(),
    receiveOrder: jest.fn(),
    transitionOrderStatus: jest.fn(),
    transitionReturnStatus: jest.fn(),
    validateReturnLines: jest.fn(),
    validateOrderLines: jest.fn(),
    createInvoice: jest.fn(),
    findInvoicesByTenant: jest.fn(),
    findInvoiceById: jest.fn(),
    findInvoiceLines: jest.fn(),
    findInvoiceQuantitiesByOrderLines: jest.fn(),
    updateInvoice: jest.fn(),
    transitionInvoiceStatus: jest.fn(),
    markOrderInvoiced: jest.fn(),
    markOrderClosed: jest.fn(),
    hasOpenInvoicesForOrder: jest.fn(),
    hasOpenReturnsForOrder: jest.fn(),
    appendOutboxEvent: jest.fn(),
  };
  const mockEventEmitter = { emit: jest.fn(), emitAsync: jest.fn().mockResolvedValue([]) };
  const mockCreateDocument = { execute: jest.fn() };
  const mockTaxCreateMany = jest.fn();
  const mockTaxDeleteMany = jest.fn();
  const mockDocumentLineFindMany = jest.fn();
  const mockPrisma = {
    product: {
      findMany: jest.fn(async ({ where }: any) =>
        where.id.in.map((id: string) => ({
          id,
          baseUnit: 'unit',
          purchaseUnit: 'unit',
          conversionFactor: 1,
        })),
      ),
    },
    documentLine: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (callback: any) =>
      callback({
        documentLine: { findMany: mockDocumentLineFindMany, update: jest.fn() },
        purchaseOrderLineTax: { createMany: mockTaxCreateMany, deleteMany: mockTaxDeleteMany },
      }),
    ),
  };
  const mockFx = {
    resolve: jest.fn().mockResolvedValue({
      baseCurrency: 'VES',
      exchangeRate: { toString: () => '1' },
      officialRate: null,
      rateVariancePct: { toString: () => '0' },
      rateSource: 'BASE',
      rateFrozenAt: new Date('2026-11-18T00:00:00.000Z'),
      rateReason: null,
      requiresAudit: false,
      thresholdPct: { toString: () => '5' },
      exceedsThreshold: false,
    }),
  };
  const mockFiscal = {
    calculate: jest.fn(async ({ lines }: any) => {
      const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
      const calculatedLines = (lines ?? []).map((line: any, lineIndex: number) => {
        const gross = line.quantity * line.unitCost;
        const taxAmount = (gross * (line.taxRate ?? 16)) / 100;
        return {
          lineIndex,
          subtotal: round(gross),
          discountAmount: 0,
          taxAmount: round(taxAmount),
          withholdingAmount: 0,
          lineTotal: round(gross + taxAmount),
          taxes: [
            {
              taxType: 'IVA_DEBIT',
              baseImponible: gross,
              percentage: line.taxRate ?? 16,
              amount: taxAmount,
              isWithholding: false,
            },
          ],
        };
      });
      return {
        country: 'VE',
        subtotal: round(calculatedLines.reduce((sum: number, line: any) => sum + line.subtotal, 0)),
        discountAmount: 0,
        globalDiscountAmount: 0,
        taxAmount: round(
          calculatedLines.reduce((sum: number, line: any) => sum + line.taxAmount, 0),
        ),
        withholdingAmount: 0,
        total: round(calculatedLines.reduce((sum: number, line: any) => sum + line.lineTotal, 0)),
        lines: calculatedLines,
      };
    }),
  };
  const mockAudit = { log: jest.fn() };

  beforeEach(() => {
    service = new PurchaseOrderService(
      mockRepo,
      mockEventEmitter as any,
      mockCreateDocument as any,
      mockPrisma as any,
      mockFx as any,
      mockFiscal as any,
      mockAudit as any,
    );
    jest.clearAllMocks();
    (mockRepo.findVendorDeliveryDays as jest.Mock).mockResolvedValue(null);
    mockCreateDocument.execute.mockResolvedValue({ id: 'doc-new' });
    mockDocumentLineFindMany.mockResolvedValue([{ id: 'dl-1' }, { id: 'dl-2' }]);
    mockTaxDeleteMany.mockResolvedValue({ count: 0 });
  });

  const dateIn = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  it('should create an order', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1', status: 'pending' });
    const result = await service.create({
      tenantId: 't1',
      createdById: 'u1',
      documentId: 'doc-1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 200,
      total: 1000,
      currency: 'VES',
    });
    expect(result).toHaveProperty('id', 'po-1');
  });

  it('persists the review header fields and the requested status', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-review', status: 'issued' });

    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 136,
      total: 936,
      currency: 'VES',
      status: 'issued',
      supplierTaxIdValue: 'J-123456789',
      supplierTaxIdCountry: 'VE',
      supplierTaxIdType: 'J',
      supplierFiscalCondition: 'CONTRIBUYENTE',
      paymentTerms: '30 días',
      issueDate: '2026-11-18',
      supplierQuoteReference: 'COT-42',
      globalDiscountRate: 5,
      globalDiscountAmount: 40,
      withholdingAmount: 12,
      supplierNotes: 'Entregar en almacén',
      internalNotes: 'Uso interno',
    });

    expect(mockRepo.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'issued',
        supplierTaxIdValue: 'J-123456789',
        supplierTaxIdCountry: 'VE',
        supplierTaxIdType: 'J',
        supplierFiscalCondition: 'CONTRIBUYENTE',
        paymentTerms: '30 días',
        issueDate: '2026-11-18',
        supplierQuoteReference: 'COT-42',
        baseCurrency: 'VES',
        baseTotal: 936,
        globalDiscountRate: 5,
        globalDiscountAmount: 40,
        withholdingAmount: 12,
        supplierNotes: 'Entregar en almacén',
        internalNotes: 'Uso interno',
      }),
    );
  });

  it('forwards the global discount rate to the fiscal engine', async () => {
    const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
    const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });
    mockDocumentLineFindMany.mockResolvedValueOnce([{ id: 'dl-1' }]);

    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 1,
      taxAmount: 1,
      total: 2,
      currency: 'VES',
      globalDiscountRate: 7.5,
      supplierQuoteReference: 'QUOTE-1',
      lines: [{ productId, warehouseId, quantity: 1, unitCost: 10, taxRate: 16 }],
    });

    expect(mockFiscal.calculate).toHaveBeenCalledWith(
      expect.objectContaining({ globalDiscountRate: 7.5 }),
    );
  });

  it('writes the RATE_EXCEPTION audit inside the order transaction', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-fx' });
    mockFx.resolve.mockResolvedValueOnce({
      baseCurrency: 'VES',
      exchangeRate: { toString: () => '50' },
      officialRate: { toString: () => '40' },
      rateVariancePct: { toString: () => '25' },
      rateSource: 'MANUAL',
      rateFrozenAt: new Date('2026-11-18T00:00:00.000Z'),
      rateReason: 'Cierre de mesa cambiaria',
      requiresAudit: true,
      thresholdPct: { toString: () => '5' },
      exceedsThreshold: true,
    });

    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 200,
      total: 1000,
      currency: 'USD',
      manualRate: 50,
      rateReason: 'Cierre de mesa cambiaria',
    });

    const createCall = (mockRepo.createOrder as jest.Mock).mock.calls[0][0];
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RATE_EXCEPTION',
        entityId: 'po-fx',
        tx: createCall.tx,
      }),
    );
  });

  it('normalizes the legacy VED currency to VES', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });
    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 0,
      taxAmount: 0,
      total: 0,
      currency: 'VED',
    });
    expect(mockRepo.createOrder).toHaveBeenCalledWith(expect.objectContaining({ currency: 'VES' }));
    expect(mockCreateDocument.execute).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'VES' }),
      expect.anything(),
    );
  });

  it('creates a purchase document when no documentId is provided', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 200,
      total: 1000,
      currency: 'VES',
    });

    expect(mockCreateDocument.execute).toHaveBeenCalledWith(
      expect.objectContaining({ documentType: 'purchase_order' }),
      { tenantId: 't1', userId: 'u1' },
    );
    expect(mockRepo.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: 'doc-new' }),
    );
  });

  describe('create with product lines', () => {
    const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
    const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';
    const lines = [
      { productId, warehouseId, quantity: 2, unitCost: 10.5, taxRate: 16 },
      { productId, warehouseId, quantity: 1, unitCost: 5, description: 'Extra' },
    ];
    const baseInput = {
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 1,
      taxAmount: 1,
      total: 2,
      currency: 'VES',
      supplierQuoteReference: 'QUOTE-1',
    };

    it('validates lines and derives totals, ignoring the client totals', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

      await service.create({ ...baseInput, lines });

      expect(mockRepo.validateOrderLines).toHaveBeenCalledWith(
        't1',
        'v1',
        expect.arrayContaining([
          expect.objectContaining({
            productId,
            unitOfMeasure: 'unit',
            conversionFactor: 1,
            priceSource: 'MANUAL',
          }),
        ]),
      );
      expect(mockCreateDocument.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          documentType: 'purchase_order',
          currency: 'VES',
          lines: [
            expect.objectContaining({
              description: 'Purchase order line',
              quantity: 2,
              unitPrice: 10.5,
              taxRate: 16,
              productId,
              warehouseId,
            }),
            expect.objectContaining({
              description: 'Extra',
              quantity: 1,
              unitPrice: 5,
              taxRate: 16,
              productId,
              warehouseId,
            }),
          ],
        }),
        { tenantId: 't1', userId: 'u1' },
      );
      expect(mockRepo.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ subtotal: 26, taxAmount: 4.16, total: 30.16 }),
      );
    });

    it('forwards explicit taxes to the document with canonical IVA taxRate', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });
      const taxedLines = [
        {
          ...lines[0],
          taxRate: 19,
          taxes: [
            { taxType: 'IVA_DEBIT', percentage: 16, isWithholding: false },
            { taxType: 'IGTF', percentage: 3, isWithholding: false },
          ],
        },
      ];
      mockDocumentLineFindMany.mockResolvedValueOnce([{ id: 'dl-1' }]);

      await service.create({ ...baseInput, lines: taxedLines });

      expect(mockCreateDocument.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [
            expect.objectContaining({
              taxRate: 16,
              taxes: [
                expect.objectContaining({ taxType: 'IVA_DEBIT', percentage: 16 }),
                expect.objectContaining({ taxType: 'IGTF', percentage: 3 }),
              ],
            }),
          ],
        }),
        expect.anything(),
      );
    });

    it('persists line tax details inside the order transaction', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });
      mockCreateDocument.execute.mockResolvedValueOnce({
        id: 'doc-new',
        lines: [{ id: 'dl-1' }, { id: 'dl-2' }],
      });

      await service.create({ ...baseInput, lines });

      expect(mockTaxCreateMany).toHaveBeenCalledWith({
        data: [
          {
            tenantId: 't1',
            lineId: 'dl-1',
            taxType: 'IVA_DEBIT',
            baseImponible: 21,
            percentage: 16,
            amount: 3.36,
            isWithholding: false,
          },
          {
            tenantId: 't1',
            lineId: 'dl-2',
            taxType: 'IVA_DEBIT',
            baseImponible: 5,
            percentage: 16,
            amount: 0.8,
            isWithholding: false,
          },
        ],
      });
    });

    it('persists line tax details when a pre-existing documentId is supplied', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-existing-doc' });
      mockDocumentLineFindMany.mockResolvedValueOnce([{ id: 'dl-existing-1' }]);

      await service.create({ ...baseInput, documentId: 'doc-existing', lines: [lines[0]] });

      expect(mockDocumentLineFindMany).toHaveBeenCalledWith({
        where: { documentId: 'doc-existing', document: { tenantId: 't1' } },
        orderBy: { lineNumber: 'asc' },
        select: { id: true, lineNumber: true },
      });
      expect(mockCreateDocument.execute).not.toHaveBeenCalled();
      expect(mockTaxCreateMany).toHaveBeenCalledWith({
        data: [
          {
            tenantId: 't1',
            lineId: 'dl-existing-1',
            taxType: 'IVA_DEBIT',
            baseImponible: 21,
            percentage: 16,
            amount: 3.36,
            isWithholding: false,
          },
        ],
      });
    });

    it('rejects a pre-existing document that has no lines for the purchase order', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-empty-doc' });
      mockDocumentLineFindMany.mockResolvedValueOnce([]);

      await expect(
        service.create({ ...baseInput, documentId: 'doc-empty', lines: [lines[0]] }),
      ).rejects.toThrow('Purchase order lines do not match the generated document');

      expect(mockTaxCreateMany).not.toHaveBeenCalled();
    });

    it('rounds derived totals to two decimals like the order form', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });
      const roundedLines = [
        { productId, warehouseId, quantity: 40, unitCost: 0.32, taxRate: 3 },
        { productId, warehouseId, quantity: 1, unitCost: 16.5 },
      ];

      await service.create({ ...baseInput, lines: roundedLines });

      expect(mockRepo.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          subtotal: 29.3,
          taxAmount: 3.02,
          total: 32.32,
        }),
      );
    });

    it('does not write when the repository rejects the lines', async () => {
      (mockRepo.validateOrderLines as jest.Mock).mockRejectedValueOnce(
        new Error('Product and active warehouse must belong to the effective tenant'),
      );

      await expect(service.create({ ...baseInput, lines })).rejects.toThrow('effective tenant');
      expect(mockCreateDocument.execute).not.toHaveBeenCalled();
      expect(mockRepo.createOrder).not.toHaveBeenCalled();
    });
  });

  it('keeps the legacy synthetic line and client totals when lines are omitted', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

    await service.create({
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 200,
      total: 1000,
      currency: 'VES',
    });

    expect(mockRepo.validateOrderLines).not.toHaveBeenCalled();
    expect(mockCreateDocument.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ description: 'Purchase order', quantity: 1, unitPrice: 800, taxRate: 25 }],
      }),
      { tenantId: 't1', userId: 'u1' },
    );
    expect(mockRepo.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ subtotal: 800, taxAmount: 200, total: 1000 }),
    );
  });

  describe('expected date', () => {
    const baseInput = {
      tenantId: 't1',
      createdById: 'u1',
      vendorId: 'v1',
      subtotal: 800,
      taxAmount: 200,
      total: 1000,
      currency: 'VES',
    };

    it('auto-fills from the vendor delivery days when omitted', async () => {
      (mockRepo.findVendorDeliveryDays as jest.Mock).mockResolvedValue(5);
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

      await service.create(baseInput);

      expect(mockRepo.findVendorDeliveryDays).toHaveBeenCalledWith('t1', 'v1');
      expect(mockRepo.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ expectedDate: dateIn(5) }),
      );
    });

    it('keeps an explicit expected date and skips the vendor lookup', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

      await service.create({ ...baseInput, expectedDate: '2030-01-15' });

      expect(mockRepo.findVendorDeliveryDays).not.toHaveBeenCalled();
      expect(mockRepo.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ expectedDate: '2030-01-15' }),
      );
    });

    it('leaves the expected date empty when the vendor has no delivery days', async () => {
      (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'po-1' });

      await service.create(baseInput);

      expect(mockRepo.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ expectedDate: undefined }),
      );
    });
  });

  it('should list orders', async () => {
    (mockRepo.findOrdersByTenant as jest.Mock).mockResolvedValue([{ id: 'po-1' }]);
    const result = await service.findAll('t1');
    expect(result).toHaveLength(1);
  });

  it('should throw when order not found', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue(null);
    await expect(service.findById('missing')).rejects.toThrow('Purchase order not found');
  });

  it('should update an existing order', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'po-1' });
    (mockRepo.updateOrder as jest.Mock).mockResolvedValue({ id: 'po-1', total: 1200 });
    const result = await service.update('po-1', { total: 1200 });
    expect(result).toHaveProperty('total', 1200);
  });

  it('should delete an existing order', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'po-1' });
    await service.delete('po-1');
    expect(mockRepo.deleteOrder).toHaveBeenCalledWith('po-1');
  });

  describe('approve', () => {
    it('should approve a pending order', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        status: 'pending',
      });
      (mockRepo.transitionOrderStatus as jest.Mock).mockResolvedValue({
        id: 'po-1',
        status: 'approved',
      });
      const result = await service.approve('po-1');
      expect(result).toHaveProperty('status', 'approved');
    });

    it('should throw if the order is not awaiting approval', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        status: 'approved',
      });
      await expect(service.approve('po-1')).rejects.toThrow(
        'Only issued purchase orders can be approved',
      );
    });
  });

  describe('transitionStatus', () => {
    it.each([
      ['draft', 'issued'],
      ['pending', 'issued'],
    ])('allows %s -> %s', async (from, to) => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        status: from,
      });
      (mockRepo.transitionOrderStatus as jest.Mock).mockResolvedValue({ id: 'po-1', status: to });
      await expect(service.transitionStatus('po-1', to, 't1', 'u-1')).resolves.toHaveProperty(
        'status',
        to,
      );
      expect(mockRepo.transitionOrderStatus).toHaveBeenCalledWith('po-1', 't1', from, to);
    });

    it('allows cancellation only through the lifecycle transition when no receipts exist', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        documentId: 'doc-1',
        status: 'pending',
      });
      (mockRepo.hasOpenInvoicesForOrder as jest.Mock).mockResolvedValue(false);
      (mockRepo.hasOpenReturnsForOrder as jest.Mock).mockResolvedValue(false);
      (mockRepo.transitionOrderStatus as jest.Mock).mockResolvedValue({
        id: 'po-1',
        status: 'cancelled',
      });

      await expect(service.transitionStatus('po-1', 'cancelled', 't1')).resolves.toHaveProperty(
        'status',
        'cancelled',
      );
      expect(mockRepo.transitionOrderStatus).toHaveBeenCalledWith(
        'po-1',
        't1',
        'pending',
        'cancelled',
      );
    });

    it.each([
      ['pending', 'received'],
      ['received', 'cancelled'],
      ['cancelled', 'approved'],
    ])('rejects %s -> %s', async (from, to) => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        status: from,
      });
      await expect(service.transitionStatus('po-1', to, 't1')).rejects.toThrow(
        ['issued', 'cancelled'].includes(to) ? 'Cannot transition' : 'Use the dedicated',
      );
      expect(mockRepo.transitionOrderStatus).not.toHaveBeenCalled();
    });
  });

  describe('receive contract', () => {
    const context = { tenantId: 't1', userId: 'u1' };
    const operationId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';

    it.each([
      undefined,
      { lines: [] },
      { lines: [{ lineId: 'l1', quantity: 0 }] },
      { lines: [{ lineId: 'l1', quantity: -1 }] },
      {
        lines: [
          { lineId: 'l1', quantity: 1 },
          { lineId: 'l1', quantity: 2 },
        ],
      },
    ])('rejects invalid batches before writing', async (dto) => {
      await expect(service.receive('po-1', dto, context)).rejects.toThrow();
      expect(mockRepo.receiveOrder).not.toHaveBeenCalled();
      expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
    });

    it('delegates deltas without immediate event dispatch', async () => {
      (mockRepo.receiveOrder as jest.Mock).mockResolvedValue({
        order: { id: 'po-1', status: 'partial' },
        event: { metadata: { operationId, lines: [] } },
      });
      await service.receive(
        'po-1',
        { operationId, lines: [{ lineId: 'l1', quantity: 3 }] },
        context,
      );
      expect(mockRepo.receiveOrder).toHaveBeenCalledWith(
        'po-1',
        expect.objectContaining({ operationId, lines: [{ lineId: 'l1', quantity: 3 }] }),
        context,
      );
      expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
    });

    it('does not emit after a transaction fails', async () => {
      (mockRepo.receiveOrder as jest.Mock).mockRejectedValue(new Error('conflict'));
      await expect(
        service.receive('po-1', { operationId, lines: [{ lineId: 'l1', quantity: 3 }] }, context),
      ).rejects.toThrow('conflict');
      expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
    });

    it('completes remaining quantities through the same atomic operation', async () => {
      (mockRepo.receiveOrder as jest.Mock).mockResolvedValue({
        order: { status: 'received' },
        event: { metadata: { operationId, lines: [] } },
      });
      await service.completeReceive('po-1', { operationId }, context);
      expect(mockRepo.receiveOrder).toHaveBeenCalledWith(
        'po-1',
        { operationId, complete: true },
        context,
      );
    });
  });

  describe('returnOrder', () => {
    it('should return items from received order', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
        id: 'po-1',
        tenantId: 't1',
        status: 'received',
      });
      (mockRepo.createReturn as jest.Mock).mockResolvedValue({ id: 'ret-1', total: 200 });

      const result = await service.returnOrder('po-1', {
        reason: 'Damaged',
        subtotal: 180,
        taxAmount: 20,
        total: 200,
        lines: [
          {
            purchaseOrderLineId: 'line-1',
            productId: 'p1',
            warehouseId: 'w1',
            quantity: 2,
            unitPrice: 100,
          },
        ],
      });

      expect(result).toHaveProperty('id', 'ret-1');
      expect(mockEventEmitter.emitAsync).not.toHaveBeenCalled();
      expect(mockRepo.createReturn).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 't1',
          lines: [
            {
              purchaseOrderLineId: 'line-1',
              productId: 'p1',
              warehouseId: 'w1',
              quantity: 2,
              unitPrice: 100,
            },
          ],
        }),
      );
    });

    it('should throw if order not received', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'po-1', status: 'pending' });
      await expect(
        service.returnOrder('po-1', {
          reason: 'Damaged',
          subtotal: 180,
          taxAmount: 20,
          total: 200,
          lines: [],
        }),
      ).rejects.toThrow('Only partially or fully received purchase orders can be returned');
    });
  });

  it('rejects tenant-mismatched order lookups and writes', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
      id: 'po-1',
      tenantId: 'other',
      status: 'pending',
    });
    await expect(service.findById('po-1', 't1')).rejects.toThrow('not found');
    await expect(service.approve('po-1', 't1')).rejects.toThrow('not found');
    await expect(service.update('po-1', { total: 1 }, 't1')).rejects.toThrow('not found');
    await expect(service.delete('po-1', 't1')).rejects.toThrow('not found');
    expect(mockRepo.updateOrder).not.toHaveBeenCalled();
  });

  it('rejects status bypass into received', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'po-1', status: 'approved' });
    await expect(service.update('po-1', { status: 'received' })).rejects.toThrow('lifecycle');
    expect(mockRepo.updateOrder).not.toHaveBeenCalled();
  });
});
