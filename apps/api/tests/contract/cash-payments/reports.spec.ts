import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { createTestApp } from '../../helpers/test-setup';

describe('Cash X/Z Reports API (contract)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/cash-payments/sessions/:id/reports should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/cash-payments/sessions/session-1/reports')
      .expect(401);
  });

  it('POST /api/v1/cash-payments/sessions/:id/reports/x should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/cash-payments/sessions/session-1/reports/x')
      .expect(401);
  });

  it('GET /api/v1/cash-payments/reports/:id should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/cash-payments/reports/report-1')
      .expect(401);
  });

  it('GET /api/v1/cash-payments/reports/:id/export should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/cash-payments/reports/report-1/export')
      .expect(401);
  });
});
