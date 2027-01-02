import { WalletService } from '../../../src/modules/cash-payments/application/wallet.service';

describe('WalletService', () => {
  let service: WalletService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      wallet: { findUnique: jest.fn().mockResolvedValue({ id: 'w-1', tenantId: 't1', balance: 100 }), findFirst: jest.fn().mockResolvedValue({ id: 'w-1', tenantId: 't1', balance: 100 }) },
      walletMovement: { findMany: jest.fn() },
      salesOrder: { findMany: jest.fn().mockResolvedValue([]) },
      salesInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      purchaseInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      paymentLine: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new WalletService(mockPrisma, {} as any);
  });

  describe('findMovements', () => {
    it('resolves the payment reference for wallet movements', async () => {
      mockPrisma.wallet.findUnique.mockResolvedValue({
        id: 'w-1',
        tenantId: 't1',
        balance: 100,
      });
      mockPrisma.walletMovement.findMany.mockResolvedValue([
        {
          id: 'm-1',
          type: 'in',
          amount: 100,
          currency: 'USD',
          exchangeRate: 1,
          accountAmount: 100,
          referenceType: 'sales_order',
          referenceId: 'so-1',
          paymentMethod: 'digital',
          description: 'POS sale 1',
          createdAt: new Date('2026-11-28T18:57:00.000Z'),
        },
      ]);
      mockPrisma.salesOrder.findMany.mockResolvedValue([
        { id: 'so-1', document: { documentNumber: 'FAC-001' } },
      ]);
      mockPrisma.paymentLine.findMany.mockResolvedValue([
        {
          documentType: 'sales_order',
          documentId: 'so-1',
          method: 'digital',
          currency: 'USD',
          amount: 100,
          paymentReference: '12345678901',
        },
      ]);

      const result = await service.findMovements('t1', 'w-1');

      expect(mockPrisma.paymentLine.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            destinationType: 'WALLET',
            destinationId: 'w-1',
          }),
        }),
      );
      expect(result.movements[0]).toMatchObject({
        paymentReference: '12345678901',
        documentNumber: 'FAC-001',
        reference: '12345678901',
        balanceAfter: 100,
      });
    });
  });
});
