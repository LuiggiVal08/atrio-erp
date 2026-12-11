import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

import { createTestApp, seedTestData, cleanupTestData, TestSeed } from '../../helpers/test-setup';

describe('Currency Config API (contract)', () => {
  let app: INestApplication;
  let seed: TestSeed;

  beforeAll(async () => {
    app = await createTestApp();
    seed = await seedTestData(app, { enabledModules: ['localization', 'cash-payments'] });
  });

  afterAll(async () => {
    await cleanupTestData(app, seed);
    await app.close();
  });

  it('PUT /api/v1/localization/currencies/:currency accepts four-letter codes', async () => {
    const res = await request(app.getHttpServer())
      .put('/api/v1/localization/currencies/USDT')
      .set('Authorization', `Bearer ${seed.token}`)
      .set('X-Tenant-ID', seed.tenantId)
      .send({ isEnabled: true })
      .expect(200);

    expect(res.body.currency).toBe('USDT');
    expect(res.body.isEnabled).toBe(true);
  });
});
