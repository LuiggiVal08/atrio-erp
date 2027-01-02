import { BankAccountService } from '../../../src/modules/cash-payments/application/bank-account.service';
import { CashPaymentsRepository } from '../../../src/modules/cash-payments/domain/cash-payments.repository.interface';

describe('BankAccountService', () => {
  let service: BankAccountService;
  let mockPrisma: any;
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

  beforeEach(() => {
    mockPrisma = {
      bankMovement: { findMany: jest.fn() },
      salesOrder: { findMany: jest.fn().mockResolvedValue([]) },
      salesInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      purchaseInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      paymentLine: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new BankAccountService(mockRepo, mockPrisma);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a bank account', async () => {
      (mockRepo.createBankAccount as jest.Mock).mockResolvedValue({
        id: 'ba-1',
        name: 'Main Account',
        accountNumber: '12345',
        bankName: 'Test Bank',
        accountType: 'checking',
        isActive: true,
      });
      const dto = {
        tenantId: 't1',
        name: 'Main Account',
        accountNumber: '12345',
        bankName: 'Test Bank',
        accountType: 'checking',
      };
      const result = await service.create(dto);
      expect(result).toHaveProperty('name', 'Main Account');
      expect(mockRepo.createBankAccount).toHaveBeenCalledWith(dto);
    });
  });

  describe('findAll', () => {
    it('should return all active accounts for tenant', async () => {
      (mockRepo.findAllBankAccounts as jest.Mock).mockResolvedValue([
        { id: 'ba-1', name: 'Main Account' },
      ]);
      const result = await service.findAll('t1');
      expect(result).toHaveLength(1);
    });
  });

  describe('findById', () => {
    it('should return account by id', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue({ id: 'ba-1' });
      const result = await service.findById('ba-1', 't1');
      expect(result).toHaveProperty('id', 'ba-1');
    });

    it('should throw when not found', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue(null);
      await expect(service.findById('missing', 't1')).rejects.toThrow('Bank account not found');
    });
  });

  describe('findMovements', () => {
    const movements = [
      {
        id: 'm-1',
        type: 'in',
        amount: 100,
        currency: 'VES',
        exchangeRate: 1,
        accountAmount: 100,
        referenceType: 'sales_order',
        referenceId: 'so-1',
        paymentMethod: 'digital',
        description: 'POS sale 1',
        createdAt: new Date('2026-11-28T18:57:00.000Z'),
      },
      {
        id: 'm-2',
        type: 'in',
        amount: 50,
        currency: 'VES',
        exchangeRate: 1,
        accountAmount: 50,
        referenceType: 'sales_order',
        referenceId: 'so-2',
        paymentMethod: 'digital',
        description: 'POS sale 2',
        createdAt: new Date('2026-11-27T18:57:00.000Z'),
      },
    ];

    beforeEach(() => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue({
        id: 'ba-1',
        tenantId: 't1',
        balance: 150,
      });
      mockPrisma.bankMovement.findMany.mockResolvedValue(movements);
    });

    it('resolves the payment reference and document number', async () => {
      mockPrisma.salesOrder.findMany.mockResolvedValue([
        { id: 'so-1', document: { documentNumber: 'FAC-001' } },
        { id: 'so-2', document: { documentNumber: 'FAC-002' } },
      ]);
      mockPrisma.paymentLine.findMany.mockResolvedValue([
        {
          documentType: 'sales_order',
          documentId: 'so-1',
          method: 'digital',
          currency: 'VES',
          amount: 100,
          paymentReference: '12345678901',
        },
        {
          documentType: 'sales_order',
          documentId: 'so-2',
          method: 'digital',
          currency: 'VES',
          amount: 50,
          paymentReference: '98765432109',
        },
      ]);

      const result = await service.findMovements('t1', 'ba-1');

      expect(result.movements).toHaveLength(2);
      expect(result.movements[0]).toMatchObject({
        paymentReference: '12345678901',
        documentNumber: 'FAC-001',
        reference: '12345678901',
        balanceAfter: 150,
      });
      expect(result.movements[1]).toMatchObject({
        paymentReference: '98765432109',
        documentNumber: 'FAC-002',
        reference: '98765432109',
        balanceAfter: 50,
      });
    });

    it('filters movements by the last four digits of the payment reference', async () => {
      mockPrisma.salesOrder.findMany.mockResolvedValue([
        { id: 'so-1', document: { documentNumber: 'FAC-001' } },
        { id: 'so-2', document: { documentNumber: 'FAC-002' } },
      ]);
      mockPrisma.paymentLine.findMany.mockResolvedValue([
        {
          documentType: 'sales_order',
          documentId: 'so-1',
          method: 'digital',
          currency: 'VES',
          amount: 100,
          paymentReference: '12345678901',
        },
        {
          documentType: 'sales_order',
          documentId: 'so-2',
          method: 'digital',
          currency: 'VES',
          amount: 50,
          paymentReference: '98765432109',
        },
      ]);

      const result = await service.findMovements('t1', 'ba-1', '8901');

      expect(result.movements).toHaveLength(1);
      expect(result.movements[0].id).toBe('m-1');
      expect(result.movements[0].balanceAfter).toBe(150);
    });

    it('filters movements for a single day and keeps the running balance', async () => {
      mockPrisma.salesOrder.findMany.mockResolvedValue([
        { id: 'so-1', document: { documentNumber: 'FAC-001' } },
        { id: 'so-2', document: { documentNumber: 'FAC-002' } },
      ]);
      mockPrisma.paymentLine.findMany.mockResolvedValue([
        {
          documentType: 'sales_order',
          documentId: 'so-1',
          method: 'digital',
          currency: 'VES',
          amount: 100,
          paymentReference: '12345678901',
        },
        {
          documentType: 'sales_order',
          documentId: 'so-2',
          method: 'digital',
          currency: 'VES',
          amount: 50,
          paymentReference: '98765432109',
        },
      ]);

      const result = await service.findMovements(
        't1',
        'ba-1',
        undefined,
        '2026-11-28',
        '2026-11-28',
      );

      expect(result.movements).toHaveLength(1);
      expect(result.movements[0]).toMatchObject({
        id: 'm-1',
        balanceAfter: 150,
      });
    });

    it('rejects an invalid date range', async () => {
      await expect(
        service.findMovements('t1', 'ba-1', undefined, '2026-11-29', '2026-11-28'),
      ).rejects.toThrow('Invalid date range');
    });

    it('falls back to the document number when no payment line matches', async () => {
      mockPrisma.salesOrder.findMany.mockResolvedValue([
        { id: 'so-1', document: { documentNumber: 'FAC-001' } },
      ]);

      const result = await service.findMovements('t1', 'ba-1');

      expect(result.movements[0]).toMatchObject({
        paymentReference: null,
        documentNumber: 'FAC-001',
        reference: 'FAC-001',
      });
    });
  });

  describe('update', () => {
    it('should update a bank account', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue({ id: 'ba-1' });
      (mockRepo.updateBankAccount as jest.Mock).mockResolvedValue({
        id: 'ba-1',
        name: 'Updated Account',
      });
      const result = await service.update('ba-1', 't1', { name: 'Updated Account' });
      expect(result).toHaveProperty('name', 'Updated Account');
    });

    it('should throw when not found', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue(null);
      await expect(service.update('missing', 't1', { name: 'X' })).rejects.toThrow(
        'Bank account not found',
      );
    });
  });

  describe('delete', () => {
    it('should soft-delete a bank account', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue({ id: 'ba-1' });
      (mockRepo.deleteBankAccount as jest.Mock).mockResolvedValue(undefined);
      await service.delete('ba-1', 't1');
      expect(mockRepo.deleteBankAccount).toHaveBeenCalledWith('ba-1', 't1');
    });

    it('should throw when not found', async () => {
      (mockRepo.findBankAccountById as jest.Mock).mockResolvedValue(null);
      await expect(service.delete('missing', 't1')).rejects.toThrow('Bank account not found');
    });
  });
});
