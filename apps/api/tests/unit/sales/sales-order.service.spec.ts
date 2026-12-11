import { SalesOrderService } from '../../../src/modules/sales/application/sales-order.service';
import { SalesRepository } from '../../../src/modules/sales/domain/sales.repository.interface';

describe('SalesOrderService', () => {
  let service: SalesOrderService;
  let prisma: any;
  const mockRepo: SalesRepository = {
    createOrder: jest.fn(),
    findOrdersByTenant: jest.fn(),
    findOrderById: jest.fn(),
    updateOrderStatus: jest.fn(),
    updateOrder: jest.fn(),
    deleteOrder: jest.fn(),
    addLine: jest.fn(),
    removeLine: jest.fn(),
    updateLineQuantity: jest.fn(),
    createInvoice: jest.fn(),
    findInvoicesByTenant: jest.fn(),
    findInvoiceById: jest.fn(),
    updateInvoiceStatus: jest.fn(),
    updateInvoice: jest.fn(),
    deleteInvoice: jest.fn(),
    payInvoice: jest.fn(),
  };

  beforeEach(() => {
    prisma = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p1',
          name: 'Product',
          sku: 'SKU-1',
          costPrice: 80,
          minMarginPercent: 20,
          category: { minMarginPercent: null },
        }),
      },
    };
    service = new SalesOrderService(mockRepo, prisma);
    jest.clearAllMocks();
    prisma.product.findFirst.mockResolvedValue({
      id: 'p1',
      name: 'Product',
      sku: 'SKU-1',
      costPrice: 80,
      minMarginPercent: 20,
      category: { minMarginPercent: null },
    });
  });

  it('should create an order', async () => {
    (mockRepo.createOrder as jest.Mock).mockResolvedValue({ id: 'ord-1', total: 1000 });
    const result = await service.create({
      tenantId: 't1',
      documentId: 'doc-1',
      clientId: 'c1',
      subtotal: 862,
      taxAmount: 138,
      total: 1000,
      currency: 'VED',
    });
    expect(result).toHaveProperty('id', 'ord-1');
  });

  it('should reject negative total', async () => {
    await expect(
      service.create({
        tenantId: 't1',
        documentId: 'doc-1',
        clientId: 'c1',
        subtotal: 0,
        taxAmount: 0,
        total: -1,
        currency: 'VED',
      }),
    ).rejects.toThrow('Total must be >= 0');
  });

  it('should list orders', async () => {
    (mockRepo.findOrdersByTenant as jest.Mock).mockResolvedValue([{ id: 'ord-1' }]);
    const result = await service.findAll('t1');
    expect(result).toHaveLength(1);
  });

  it('should throw when order not found', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue(null);
    await expect(service.findById('missing')).rejects.toThrow('Sales order not found');
  });

  it('rejects an order line that breaches the minimum margin', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
      id: 'ord-1',
      tenantId: 't1',
      lines: [],
    });

    await expect(
      service.addLine('ord-1', {
        productId: 'p1',
        productName: 'Product',
        quantity: 1,
        unitPrice: 90,
        lineTotal: 90,
      }),
    ).rejects.toThrow('minimum margin');
    expect(mockRepo.addLine).not.toHaveBeenCalled();
  });

  it('persists margin snapshots for an approved price override', async () => {
    (mockRepo.findOrderById as jest.Mock).mockResolvedValue({
      id: 'ord-1',
      tenantId: 't1',
      lines: [],
    });
    (mockRepo.addLine as jest.Mock).mockResolvedValue({ id: 'ord-1', total: 90 });

    await service.addLine('ord-1', {
      productId: 'p1',
      productName: 'Product',
      quantity: 1,
      unitPrice: 90,
      lineTotal: 90,
      priceOverrideReason: 'customer match',
      approvedByUserId: 'user-1',
    });

    expect(mockRepo.addLine).toHaveBeenCalledWith(
      'ord-1',
      expect.objectContaining({
        unitPrice: 90,
        costSnapshot: 80,
        minMarginPercent: 20,
        priceOverrideReason: 'customer match',
        approvedByUserId: 'user-1',
        marginCheckPassed: true,
      }),
      1,
    );
  });

  describe('update', () => {
    it('should update an existing order', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'ord-1', total: 1000 });
      (mockRepo.updateOrder as jest.Mock).mockResolvedValue({ id: 'ord-1', total: 1500 });
      const result = await service.update('ord-1', { total: 1500 });
      expect(result).toHaveProperty('total', 1500);
    });

    it('should throw if order not found', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue(null);
      await expect(service.update('missing', { total: 100 })).rejects.toThrow(
        'Sales order not found',
      );
    });

    it('should reject negative total on update', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'ord-1', total: 1000 });
      await expect(service.update('ord-1', { total: -1 })).rejects.toThrow('Total must be >= 0');
    });
  });

  describe('delete', () => {
    it('should delete an existing order', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'ord-1' });
      await service.delete('ord-1');
      expect(mockRepo.deleteOrder).toHaveBeenCalledWith('ord-1');
    });

    it('should throw if order not found', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue(null);
      await expect(service.delete('missing')).rejects.toThrow('Sales order not found');
    });
  });

  describe('updateStatus', () => {
    it('should update order status', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue({ id: 'ord-1', status: 'draft' });
      (mockRepo.updateOrderStatus as jest.Mock).mockResolvedValue({
        id: 'ord-1',
        status: 'approved',
      });
      const result = await service.updateStatus('ord-1', 'approved');
      expect(result).toHaveProperty('status', 'approved');
    });

    it('should throw if order not found', async () => {
      (mockRepo.findOrderById as jest.Mock).mockResolvedValue(null);
      await expect(service.updateStatus('missing', 'approved')).rejects.toThrow(
        'Sales order not found',
      );
    });
  });
});
