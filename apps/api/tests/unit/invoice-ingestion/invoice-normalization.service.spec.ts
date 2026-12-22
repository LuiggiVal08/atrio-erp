import { InvoiceNormalizationService } from '../../../src/modules/invoice-ingestion/application/invoice-normalization.service';

describe('InvoiceNormalizationService', () => {
  let prisma: any;
  let service: InvoiceNormalizationService;

  beforeEach(() => {
    prisma = {
      partner: { findFirst: jest.fn().mockResolvedValue(null) },
      product: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    service = new InvoiceNormalizationService(prisma);
  });

  it('matches a supplier by tax id with full confidence', async () => {
    prisma.partner.findFirst.mockResolvedValueOnce({ id: 'partner-1' });

    const draft = await service.normalize(
      'tenant-1',
      {
        supplier: { name: 'ACME', taxId: 'J-12345678-9' },
        invoice: { currency: 'ves' },
        totals: { total: '116,00' },
        lines: [],
      },
      0.9,
    );

    expect(draft.supplier.matchedPartnerId).toBe('partner-1');
    expect(draft.supplier.matchScore).toBe(1);
    expect(draft.totals.total).toBe(116);
    expect(draft.warnings).toContain('no_lines_extracted');
    expect(draft.warnings).toContain('currency_not_iso4217');
    expect(draft.confidence).toBe(0.9);
  });

  it('parses latin and anglo number formats', async () => {
    const draft = await service.normalize(
      'tenant-1',
      {
        supplier: {},
        lines: [
          { description: 'A', quantity: '1', unitPrice: '1.234,56' },
          { description: 'B', quantity: '1', unitPrice: '1,234.56' },
          { description: 'C', quantity: '1', unitPrice: '1.234' },
        ],
      },
      null,
    );

    expect(draft.lines[0].unitPrice).toBe(1234.56);
    expect(draft.lines[1].unitPrice).toBe(1234.56);
    expect(draft.lines[2].unitPrice).toBe(1.234);
  });

  it('falls back to a name match when the tax id is unknown', async () => {
    prisma.partner.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'partner-2' });

    const draft = await service.normalize(
      'tenant-1',
      { supplier: { name: 'Proveedor', taxId: 'X-1' }, lines: [] },
      null,
    );

    expect(draft.supplier.matchedPartnerId).toBe('partner-2');
    expect(draft.supplier.matchScore).toBe(0.5);
  });

  it('flags unmatched suppliers and products instead of inventing them', async () => {
    const draft = await service.normalize(
      'tenant-1',
      {
        supplier: { name: 'Desconocido' },
        invoice: { currency: 'USD', issueDate: '31/12/2026' },
        lines: [
          { description: 'Tornillo 1/4', quantity: '10', unitPrice: '2,50', lineTotal: '25' },
        ],
      },
      0.4,
    );

    expect(draft.supplier.matchedPartnerId).toBeNull();
    expect(draft.warnings).toContain('supplier_not_matched');
    expect(draft.lines[0]).toMatchObject({
      description: 'Tornillo 1/4',
      quantity: 10,
      unitPrice: 2.5,
      matchedProductId: null,
    });
    expect(draft.warnings).toContain('product_not_matched:Tornillo 1/4');
    expect(draft.invoice.issueDate).toBeNull();
  });

  it('matches products by sku first, then by name', async () => {
    prisma.product.findFirst
      .mockResolvedValueOnce({ id: 'product-sku' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'product-name' });

    const draft = await service.normalize(
      'tenant-1',
      {
        lines: [{ description: 'SKU-1', quantity: 1, unitPrice: 10 }],
        supplier: {},
      },
      null,
    );
    expect(draft.lines[0].matchedProductId).toBe('product-sku');

    const second = await service.normalize(
      'tenant-1',
      {
        lines: [{ description: 'Martillo', quantity: 2, unitPrice: 5 }],
        supplier: {},
      },
      null,
    );
    expect(second.lines[0].matchedProductId).toBe('product-name');
    expect(second.lines[0].matchScore).toBe(0.5);
  });
});
