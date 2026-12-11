import { ActivityFeedService } from '../../../src/common/audit/activity-feed.service';
import { LoginHistoryService } from '../../../src/common/audit/login-history.service';
import { SystemEventService } from '../../../src/common/audit/system-event.service';
import { PrismaService } from '../../../src/infrastructure/database/prisma.service';

describe('audit monitoring services', () => {
  const mockPrisma = {
    auditLog: { findMany: jest.fn(), count: jest.fn() },
    loginHistory: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
    systemEvent: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
  } as unknown as PrismaService;

  beforeEach(() => jest.clearAllMocks());

  it('records login attempts with tenant and status', async () => {
    const service = new LoginHistoryService(mockPrisma);
    await service.record({
      tenantId: 'tenant-1',
      userId: 'user-1',
      email: 'admin@test.com',
      status: 'FAILED',
      failureReason: 'invalid_password',
      ipAddress: '127.0.0.1',
    });

    expect(mockPrisma.loginHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        email: 'admin@test.com',
        status: 'FAILED',
        failureReason: 'invalid_password',
      }),
    });
  });

  it('filters login history by email, status and date range', async () => {
    (mockPrisma.loginHistory.findMany as jest.Mock).mockResolvedValue([]);
    (mockPrisma.loginHistory.count as jest.Mock).mockResolvedValue(0);
    const service = new LoginHistoryService(mockPrisma);

    await service.list({
      tenantId: 'tenant-1',
      email: 'admin',
      status: 'SUCCESS',
      from: '2026-01-01',
      to: '2026-01-31',
      limit: 10,
      offset: 20,
    });

    expect(mockPrisma.loginHistory.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        email: { contains: 'admin', mode: 'insensitive' },
        status: 'SUCCESS',
        createdAt: { gte: new Date('2026-01-01'), lte: new Date('2026-01-31') },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      skip: 20,
    });
  });

  it('records system events with metadata', async () => {
    const service = new SystemEventService(mockPrisma);
    await service.record({
      tenantId: 'tenant-1',
      severity: 'WARN',
      source: 'auth',
      type: 'ACCOUNT_LOCKED',
      message: 'Account locked after repeated failures',
    });

    expect(mockPrisma.systemEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ severity: 'WARN', source: 'auth', type: 'ACCOUNT_LOCKED' }),
    });
  });

  it('filters system events by severity and search', async () => {
    (mockPrisma.systemEvent.findMany as jest.Mock).mockResolvedValue([]);
    (mockPrisma.systemEvent.count as jest.Mock).mockResolvedValue(0);
    const service = new SystemEventService(mockPrisma);

    await service.list({ tenantId: 'tenant-1', severity: 'ERROR', search: 'payment' });

    const call = (mockPrisma.systemEvent.findMany as jest.Mock).mock.calls[0][0];
    expect(call.where).toMatchObject({
      tenantId: 'tenant-1',
      severity: 'ERROR',
      OR: expect.arrayContaining([{ message: { contains: 'payment', mode: 'insensitive' } }]),
    });
  });

  it('merges all activity sources sorted by date and paginates globally', async () => {
    (mockPrisma.auditLog.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'audit-1',
        action: 'UPDATE',
        entityType: 'Product',
        entityId: 'p1',
        resource: 'products',
        userId: 'user-1',
        createdAt: new Date('2026-01-01T10:00:00Z'),
        before: null,
        after: null,
      },
    ]);
    (mockPrisma.auditLog.count as jest.Mock).mockResolvedValue(1);
    (mockPrisma.loginHistory.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'login-1',
        status: 'SUCCESS',
        email: 'admin@test.com',
        userId: 'user-1',
        createdAt: new Date('2026-01-03T10:00:00Z'),
      },
    ]);
    (mockPrisma.loginHistory.count as jest.Mock).mockResolvedValue(1);
    (mockPrisma.systemEvent.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'event-1',
        severity: 'ERROR',
        type: 'SYNC_FAILED',
        message: 'Sync failed',
        source: 'integration',
        createdAt: new Date('2026-01-02T10:00:00Z'),
        metadata: null,
      },
    ]);
    (mockPrisma.systemEvent.count as jest.Mock).mockResolvedValue(1);
    const service = new ActivityFeedService(mockPrisma);

    const result = await service.list({ tenantId: 'tenant-1', limit: 2, offset: 0 });

    expect(result.total).toBe(3);
    expect(result.items.map((item) => item.id)).toEqual(['login:login-1', 'system:event-1']);
  });

  it('only queries the requested activity kind', async () => {
    (mockPrisma.loginHistory.findMany as jest.Mock).mockResolvedValue([]);
    (mockPrisma.loginHistory.count as jest.Mock).mockResolvedValue(0);
    const service = new ActivityFeedService(mockPrisma);

    await service.list({ kind: 'LOGIN', limit: 10 });

    expect(mockPrisma.loginHistory.findMany).toHaveBeenCalled();
    expect(mockPrisma.auditLog.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.systemEvent.findMany).not.toHaveBeenCalled();
  });
});
