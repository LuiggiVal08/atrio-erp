import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

import { PrismaService } from '../../src/infrastructure/database/prisma.service';
import { createTestApp, seedTestData, cleanupTestData, TestSeed } from '../helpers/test-setup';

describe('Audit Logs API (contract)', () => {
  let app: INestApplication;
  let seed: TestSeed;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/admin/audit-logs should return 200 and an object with items', async () => {
    seed = await seedTestData(app);
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${seed.token}`)
      .set('X-Tenant-ID', seed.tenantId)
      .expect(200);

    expect(res.body).toHaveProperty('items');
    expect(res.body).toHaveProperty('total');
    await cleanupTestData(app, seed);
  });

  it('GET /api/v1/admin/audit-logs/login-history returns filtered logins', async () => {
    seed = await seedTestData(app);
    const prisma = app.get(PrismaService);
    await prisma.loginHistory.create({
      data: {
        tenantId: seed.tenantId,
        userId: seed.userId,
        email: 'admin@test.com',
        status: 'SUCCESS',
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs/login-history?status=SUCCESS&email=admin')
      .set('Authorization', `Bearer ${seed.token}`)
      .set('X-Tenant-ID', seed.tenantId)
      .expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items[0].email).toBe('admin@test.com');
    await prisma.loginHistory.deleteMany({ where: { tenantId: seed.tenantId } });
    await cleanupTestData(app, seed);
  });

  it('GET /api/v1/admin/audit-logs/system-events returns events', async () => {
    seed = await seedTestData(app);
    const prisma = app.get(PrismaService);
    await prisma.systemEvent.create({
      data: {
        tenantId: seed.tenantId,
        severity: 'WARN',
        source: 'test',
        type: 'TEST_EVENT',
        message: 'A test event',
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs/system-events?severity=WARN')
      .set('Authorization', `Bearer ${seed.token}`)
      .set('X-Tenant-ID', seed.tenantId)
      .expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items[0].type).toBe('TEST_EVENT');
    await prisma.systemEvent.deleteMany({ where: { tenantId: seed.tenantId } });
    await cleanupTestData(app, seed);
  });

  it('GET /api/v1/admin/audit-logs/activity merges sources', async () => {
    seed = await seedTestData(app);
    const prisma = app.get(PrismaService);
    await prisma.loginHistory.create({
      data: {
        tenantId: seed.tenantId,
        userId: seed.userId,
        email: 'admin@test.com',
        status: 'FAILED',
      },
    });
    await prisma.systemEvent.create({
      data: {
        tenantId: seed.tenantId,
        severity: 'INFO',
        source: 'test',
        type: 'STARTUP',
        message: 'Service started',
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs/activity?kind=LOGIN')
      .set('Authorization', `Bearer ${seed.token}`)
      .set('X-Tenant-ID', seed.tenantId)
      .expect(200);

    expect(res.body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'LOGIN', title: 'Login · FAILED' })]),
    );
    await prisma.loginHistory.deleteMany({ where: { tenantId: seed.tenantId } });
    await prisma.systemEvent.deleteMany({ where: { tenantId: seed.tenantId } });
    await cleanupTestData(app, seed);
  });
});
