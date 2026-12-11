import { DocumentType } from '../../../src/modules/document-engine/domain/document.entity';
import { PrismaDocumentRepository } from '../../../src/modules/document-engine/infrastructure/prisma-document.repository';

describe('PrismaDocumentRepository.create', () => {
  it('maps the domain liability to the Prisma taxLiability field', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'doc-1', lines: [] });
    const repository = new PrismaDocumentRepository({ document: { create } } as any);

    await repository.create({
      tenantId: 'tenant-1',
      documentType: DocumentType.PURCHASE_ORDER,
      documentNumber: 'PO-1',
      currency: 'VES',
      subtotal: 100,
      taxTotal: 0,
      discountTotal: 0,
      grandTotal: 100,
      createdById: 'user-1',
      lines: [
        {
          lineNumber: 1,
          description: 'Exempt line',
          quantity: 1,
          unitPrice: 100,
          taxRate: 0,
          liability: 'EXENTO',
          taxAmount: 0,
          discountAmount: 0,
          lineTotal: 100,
        },
      ],
    });

    const storedLine = create.mock.calls[0][0].data.lines.create[0];
    expect(storedLine).toMatchObject({ taxLiability: 'EXENTO' });
    expect(storedLine).not.toHaveProperty('liability');
  });
});
