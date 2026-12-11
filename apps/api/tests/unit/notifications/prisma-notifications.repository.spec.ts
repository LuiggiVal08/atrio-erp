import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { PrismaNotificationsRepository } from '../../../src/modules/notifications/infrastructure/prisma-notifications.repository';

describe('PrismaNotificationsRepository', () => {
  const prisma = {
    notification: { deleteMany: jest.fn() },
  };
  const repository = new PrismaNotificationsRepository(prisma as unknown as PrismaService);

  beforeEach(() => jest.resetAllMocks());

  it('only removes stale alerts owned by the requested prefixes', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 2 });

    await expect(
      repository.deleteNotIn(
        'tenant-1',
        ['approval:doc-1', 'stock:p-1:w-1'],
        ['approval:', 'stock:'],
      ),
    ).resolves.toBe(2);

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        AND: [
          {
            OR: [
              { dedupeKey: { startsWith: 'approval:' } },
              { dedupeKey: { startsWith: 'stock:' } },
            ],
          },
          { dedupeKey: { notIn: ['approval:doc-1', 'stock:p-1:w-1'] } },
        ],
      },
    });
  });

  it('does not delete any notification when no stale-key namespace is supplied', async () => {
    await expect(repository.deleteNotIn('tenant-1', [], [])).resolves.toBe(0);

    expect(prisma.notification.deleteMany).not.toHaveBeenCalled();
  });
});
