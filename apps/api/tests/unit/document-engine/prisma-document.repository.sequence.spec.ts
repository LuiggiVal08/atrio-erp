import { PrismaDocumentRepository } from '../../../src/modules/document-engine/infrastructure/prisma-document.repository';

describe('PrismaDocumentRepository.getNextSequence', () => {
  it('reserves a sequence atomically instead of scanning documents', async () => {
    const upsert = jest.fn().mockResolvedValue({ nextValue: 7 });
    const prisma = { documentSequence: { upsert } } as any;
    const repository = new PrismaDocumentRepository(prisma);

    await expect(repository.getNextSequence('INV', 'tenant-1')).resolves.toBe(6);

    expect(upsert).toHaveBeenCalledWith({
      where: { tenantId_scopeKey: { tenantId: 'tenant-1', scopeKey: 'INV' } },
      update: { nextValue: { increment: 1 } },
      create: { tenantId: 'tenant-1', scopeKey: 'INV', nextValue: 2 },
      select: { nextValue: true },
    });
  });
});
