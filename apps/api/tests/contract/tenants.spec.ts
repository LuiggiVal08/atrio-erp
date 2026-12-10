import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { cleanupTestData, createTestApp, seedTestData, TestSeed } from '../helpers/test-setup';
import { PrismaService } from '../../src/infrastructure/database/prisma.service';

describe('Tenants API (contract)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let platformAdmin: TestSeed;
  let platformAdminEmail: string;
  let createdTenantId: string | undefined;
  const originalPlatformAdminEmails = process.env.PLATFORM_ADMIN_EMAILS;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    platformAdmin = await seedTestData(app);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: platformAdmin.userId } });
    platformAdminEmail = user.email;
  });

  afterAll(async () => {
    if (createdTenantId) {
      await prisma.localizationTax.deleteMany({ where: { tenantId: createdTenantId } });
      await prisma.userRole.deleteMany({ where: { user: { tenantId: createdTenantId } } });
      await prisma.rolePermission.deleteMany({ where: { role: { tenantId: createdTenantId } } });
      await prisma.user.deleteMany({ where: { tenantId: createdTenantId } });
      await prisma.role.deleteMany({ where: { tenantId: createdTenantId } });
      await prisma.tenant.delete({ where: { id: createdTenantId } });
    }
    await cleanupTestData(app, platformAdmin);
    if (originalPlatformAdminEmails === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
    else process.env.PLATFORM_ADMIN_EMAILS = originalPlatformAdminEmails;
    await app.close();
  });

  it('rejects tenant creation without authentication', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/tenants')
      .send({})
      .expect(401);
  });

  it('rejects authenticated users outside the platform admin allowlist', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'another-admin@example.test';
    await request(app.getHttpServer())
      .post('/api/v1/admin/tenants')
      .set('Authorization', `Bearer ${platformAdmin.token}`)
      .send({})
      .expect(403);
  });

  it('creates a tenant with the country tax presets for an allowlisted platform admin', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = platformAdminEmail;
    const uniqueId = Date.now();
    const payload = {
      slug: `test-${uniqueId}`,
      legalName: 'Test Corp',
      taxId: `J-${uniqueId}-9`,
      country: 'CO',
      timezone: 'America/Caracas',
      subscriptionPlan: 'free',
      adminEmail: `admin${uniqueId}@test.com`,
      adminName: 'Admin Test',
    };

    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/tenants')
      .set('Authorization', `Bearer ${platformAdmin.token}`)
      .send(payload)
      .expect(201);
    createdTenantId = res.body.tenant.id;

    expect(res.body).toHaveProperty('tenant');
    expect(res.body).toHaveProperty('adminUser');
    expect(res.body.tenant.legalName).toBe(payload.legalName);
    expect(res.body.tenant.status).toBe('active');
    expect(res.body.tenant.country).toBe('CO');
    expect(res.body.tenant.baseCurrency).toBe('COP');
    expect(res.body.tenant.localization.features.supportsAutomaticWithholdings).toBe(true);

    const taxes = await prisma.localizationTax.findMany({
      where: { tenantId: res.body.tenant.id },
      orderBy: { code: 'asc' },
      select: { code: true, rate: true, type: true },
    });
    expect(taxes.map((tax) => tax.code)).toEqual(['CO_EXENTO_0', 'CO_IVA_19', 'CO_IVA_5']);
    expect(taxes.map((tax) => Number(tax.rate))).toEqual([0, 19, 5]);
  });
});
