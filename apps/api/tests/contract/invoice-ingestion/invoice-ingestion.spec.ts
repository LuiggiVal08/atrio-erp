import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';

import { createTestApp } from '../../helpers/test-setup';

describe('Invoice Ingestion API (contract)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/v1/invoice-ingestion/scans should return 401 without auth', async () => {
    await request(app.getHttpServer()).post('/api/v1/invoice-ingestion/scans').expect(401);
  });

  it('GET /api/v1/invoice-ingestion/scans should return 401 without auth', async () => {
    await request(app.getHttpServer()).get('/api/v1/invoice-ingestion/scans').expect(401);
  });

  it('GET /api/v1/invoice-ingestion/scans/:id should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/invoice-ingestion/scans/00000000-0000-0000-0000-000000000000')
      .expect(401);
  });

  it('GET /api/v1/invoice-ingestion/scans/:id/prefill should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/invoice-ingestion/scans/00000000-0000-0000-0000-000000000000/prefill')
      .expect(401);
  });

  it('POST /api/v1/invoice-ingestion/scans/:id/apply should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/invoice-ingestion/scans/00000000-0000-0000-0000-000000000000/apply')
      .send({})
      .expect(401);
  });

  it('POST /api/v1/invoice-ingestion/scans/:id/discard should return 401 without auth', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/invoice-ingestion/scans/00000000-0000-0000-0000-000000000000/discard')
      .expect(401);
  });
});
