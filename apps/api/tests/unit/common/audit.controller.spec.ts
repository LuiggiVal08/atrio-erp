import { AuditController } from '../../../src/common/audit/audit.controller';
import { PrismaService } from '../../../src/infrastructure/database/prisma.service';

describe('AuditController', () => {
  let controller: AuditController;
  const mockPrisma = {
    auditLog: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
  } as unknown as PrismaService;
  const activityFeed = { list: jest.fn() };
  const loginHistory = { list: jest.fn() };
  const systemEvents = { list: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new AuditController(
      mockPrisma,
      activityFeed as never,
      loginHistory as never,
      systemEvents as never,
    );
  });

  it('should return filtered audit logs', async () => {
    const items = [{ id: 'log-1', action: 'product.create' }];
    (mockPrisma.auditLog.findMany as jest.Mock).mockResolvedValue(items);
    (mockPrisma.auditLog.count as jest.Mock).mockResolvedValue(1);

    const result = await controller.findAll(
      'tenant-1',
      'product.create',
      'product',
      '2026-01-01',
      '2026-12-31',
      '50',
      '0',
    );

    expect(result).toEqual({ items, total: 1 });
  });

  it('should return all audit logs without filters', async () => {
    const items = [{ id: 'log-1' }, { id: 'log-2' }];
    (mockPrisma.auditLog.findMany as jest.Mock).mockResolvedValue(items);
    (mockPrisma.auditLog.count as jest.Mock).mockResolvedValue(2);

    const result = await controller.findAll();

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(2);
  });

  it('should return a single audit log by id', async () => {
    const log = { id: 'log-1', action: 'product.create' };
    (mockPrisma.auditLog.findUniqueOrThrow as jest.Mock).mockResolvedValue(log);

    const result = await controller.findOne('log-1');

    expect(result).toEqual(log);
    expect(mockPrisma.auditLog.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: 'log-1' },
    });
  });

  it('delegates activity feed with validated filters', async () => {
    activityFeed.list.mockResolvedValue({ items: [], total: 0 });

    const result = await controller.activity(
      'tenant-1',
      'LOGIN',
      'admin',
      undefined,
      undefined,
      '10',
      '5',
    );

    expect(result).toEqual({ items: [], total: 0 });
    expect(activityFeed.list).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      kind: 'LOGIN',
      search: 'admin',
      from: undefined,
      to: undefined,
      limit: 10,
      offset: 5,
    });
  });

  it('ignores invalid enum filters', async () => {
    loginHistory.list.mockResolvedValue({ items: [], total: 0 });

    await controller.loginHistory('tenant-1', undefined, 'INVALID');

    expect(loginHistory.list).toHaveBeenCalledWith(expect.objectContaining({ status: undefined }));
  });

  it('delegates system events with severity filter', async () => {
    systemEvents.list.mockResolvedValue({ items: [], total: 0 });

    await controller.systemEvents('tenant-1', 'ERROR', 'auth');

    expect(systemEvents.list).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'ERROR',
        source: 'auth',
      }),
    );
  });
});
