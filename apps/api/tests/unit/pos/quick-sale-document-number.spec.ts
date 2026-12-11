import { QuickSaleService } from '../../../src/modules/pos/application/quick-sale.service';

describe('QuickSaleService.nextDocumentNumber', () => {
  it('reserves an atomic document sequence in the active transaction', async () => {
    const upsert = jest.fn().mockResolvedValue({ nextValue: 12 });
    const tx = { documentSequence: { upsert } };
    const service = new QuickSaleService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const documentNumber = await (service as any).nextDocumentNumber(tx, 'tenant-1');

    expect(documentNumber).toMatch(/^INV-\d{8}-000011$/);
    expect(upsert).toHaveBeenCalledWith({
      where: { tenantId_scopeKey: { tenantId: 'tenant-1', scopeKey: 'INV' } },
      update: { nextValue: { increment: 1 } },
      create: { tenantId: 'tenant-1', scopeKey: 'INV', nextValue: 2 },
      select: { nextValue: true },
    });
  });
});
