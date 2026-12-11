import { CreateDocumentUseCase } from '../../../src/modules/document-engine/application/create-document.use-case';
import {
  DocumentType,
  DocumentStatus,
} from '../../../src/modules/document-engine/domain/document.entity';
import { DocumentRepository } from '../../../src/modules/document-engine/domain/document.repository.interface';

describe('CreateDocumentUseCase', () => {
  let useCase: CreateDocumentUseCase;
  let repository: jest.Mocked<DocumentRepository>;

  beforeEach(() => {
    repository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByIdWithLines: jest.fn(),
      findAll: jest.fn(),
      updateStatus: jest.fn(),
      updateCounterDocument: jest.fn(),
      softDelete: jest.fn(),
      getNextSequence: jest.fn().mockResolvedValue(1),
    };
    useCase = new CreateDocumentUseCase(repository);
  });

  it('should create a document with calculated totals', async () => {
    const mockDoc = {
      id: 'doc-1',
      tenantId: 'tenant-1',
      documentType: DocumentType.SALES_INVOICE,
      status: DocumentStatus.DRAFT,
      documentNumber: 'INV-20260619-000001',
      currency: 'VED',
      subtotal: 1500,
      taxTotal: 240,
      discountTotal: 0,
      grandTotal: 1740,
      notes: null,
      rejectionReason: null,
      originalDocumentId: null,
      counterDocumentType: null,
      exchangeRate: null,
      createdById: 'user-1',
      approvedById: null,
      approvedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    repository.create.mockResolvedValue(mockDoc);

    const result = await useCase.execute(
      {
        documentType: DocumentType.SALES_INVOICE,
        currency: 'VED',
        lines: [
          { description: 'Widget A', quantity: 10, unitPrice: 150, taxRate: 16, discountRate: 0 },
        ],
      },
      { tenantId: 'tenant-1', userId: 'user-1' },
    );

    expect(result).toEqual(mockDoc);
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        documentType: DocumentType.SALES_INVOICE,
        subtotal: 1500,
        taxTotal: 240,
        grandTotal: 1740,
      }),
    );
  });

  it('persists withholding lines derived from explicit withholding taxes', async () => {
    repository.create.mockResolvedValue({
      id: 'doc-3',
      tenantId: 'tenant-1',
      documentType: DocumentType.PURCHASE_ORDER,
      status: DocumentStatus.DRAFT,
      documentNumber: 'PO-20260619-000002',
      currency: 'VES',
      subtotal: 100,
      taxTotal: 16,
      discountTotal: 0,
      grandTotal: 116,
      notes: null,
      rejectionReason: null,
      originalDocumentId: null,
      counterDocumentType: null,
      exchangeRate: null,
      createdById: 'user-1',
      approvedById: null,
      approvedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    } as any);

    await useCase.execute(
      {
        documentType: DocumentType.PURCHASE_ORDER,
        currency: 'VES',
        lines: [
          {
            description: 'Widget',
            quantity: 1,
            unitPrice: 100,
            taxRate: 16,
            taxes: [
              { taxType: 'IVA', percentage: 16 },
              { taxType: 'ISR', percentage: 3, isWithholding: true },
            ],
          },
        ],
      },
      { tenantId: 'tenant-1', userId: 'user-1' },
    );

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        withholdingLines: [
          expect.objectContaining({
            taxType: 'ISR',
            taxRate: 3,
            baseAmount: 100,
            amount: 3,
          }),
        ],
      }),
    );
  });

  it('derives the stored taxRate from the explicit IVA tax percentage', async () => {
    repository.create.mockResolvedValue({
      id: 'doc-2',
      tenantId: 'tenant-1',
      documentType: DocumentType.PURCHASE_ORDER,
      status: DocumentStatus.DRAFT,
      documentNumber: 'PO-20260619-000001',
      currency: 'VES',
      subtotal: 100,
      taxTotal: 16,
      discountTotal: 0,
      grandTotal: 116,
      notes: null,
      rejectionReason: null,
      originalDocumentId: null,
      counterDocumentType: null,
      exchangeRate: null,
      createdById: 'user-1',
      approvedById: null,
      approvedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    await useCase.execute(
      {
        documentType: DocumentType.PURCHASE_ORDER,
        currency: 'VES',
        lines: [
          {
            description: 'Line',
            quantity: 1,
            unitPrice: 100,
            taxRate: 19,
            taxes: [
              { taxType: 'IVA_DEBIT', percentage: 16, isWithholding: false },
              { taxType: 'IGTF', percentage: 3, isWithholding: false },
            ],
          },
        ] as any,
      },
      { tenantId: 'tenant-1', userId: 'user-1' },
    );

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        taxTotal: 16,
        lines: [expect.objectContaining({ taxRate: 16, taxAmount: 16 })],
      }),
    );
  });

  it('should throw if repository fails', async () => {
    repository.create.mockRejectedValue(new Error('DB error'));

    await expect(
      useCase.execute(
        {
          documentType: DocumentType.SALES_INVOICE,
          lines: [{ description: 'Item', quantity: 1, unitPrice: 100, taxRate: 0 }],
        },
        { tenantId: 't1', userId: 'u1' },
      ),
    ).rejects.toThrow('DB error');
  });
});
