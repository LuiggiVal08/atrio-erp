import { of, lastValueFrom } from 'rxjs';

import { AuditInterceptor } from '../../../src/common/audit/audit.interceptor';

const ENTITY_ID = '11111111-1111-4111-8111-111111111111';
const PARAM_ID = '22222222-2222-4222-8222-222222222222';
const TENANT_ID = '44444444-4444-4444-8444-444444444444';

type SetupOptions = {
  method?: string;
  url?: string;
  body?: any;
  responseBody?: any;
  params?: Record<string, string>;
  product?: any;
  modelMocks?: Record<string, any>;
};

describe('AuditInterceptor', () => {
  const setup = ({
    method = 'POST',
    url = '/api/v1/auth/activity',
    body,
    responseBody,
    params = {},
    product,
    modelMocks = {},
  }: SetupOptions) => {
    const prisma: Record<string, any> = {
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      product: { findFirst: jest.fn().mockResolvedValue(product ?? null) },
    };
    // Add mocks for any additional models needed (e.g., productionEntry, service, etc.)
    Object.entries(modelMocks).forEach(([modelName, mock]) => {
      prisma[modelName] = { findFirst: jest.fn().mockResolvedValue(mock ?? null) };
    });
    const interceptor = new AuditInterceptor(prisma as any);
    const context: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          originalUrl: url,
          ip: '127.0.0.1',
          headers: {},
          body,
          user: { id: '33333333-3333-4333-8333-333333333333', effectiveTenantId: TENANT_ID },
          params,
        }),
      }),
    };
    const next: any = { handle: () => of(responseBody) };
    return { prisma, interceptor, context, next };
  };

  const intercept = async (options: SetupOptions) => {
    const { prisma, interceptor, context, next } = setup(options);
    await lastValueFrom(interceptor.intercept(context, next));
    await new Promise(setImmediate);
    return { data: prisma.auditLog.create.mock.calls[0]?.[0]?.data, prisma };
  };

  it('stores the entity id returned by the response', async () => {
    const { data } = await intercept({ responseBody: { id: ENTITY_ID } });
    expect(data.entityId).toBe(ENTITY_ID);
  });

  it('falls back to the route param id', async () => {
    const { data } = await intercept({ responseBody: { status: 'ok' }, params: { id: PARAM_ID } });
    expect(data.entityId).toBe(PARAM_ID);
  });

  it('stores null when the operation has no entity id', async () => {
    const { data } = await intercept({ responseBody: { status: 'ok' } });
    expect(data.entityId).toBeNull();
  });

  it('ignores ids that are not UUIDs', async () => {
    const { data } = await intercept({
      responseBody: { id: 'not-a-uuid' },
      params: { id: 'unknown' },
    });
    expect(data.entityId).toBeNull();
  });

  it('loads the real before state and redacts sensitive fields', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/inventory/products/${PARAM_ID}`,
      body: { name: 'New' },
      responseBody: { id: PARAM_ID, name: 'New', passwordHash: 'new-secret' },
      params: { id: PARAM_ID },
      product: { id: PARAM_ID, tenantId: TENANT_ID, name: 'Old', passwordHash: 'old-secret' },
    });
    expect(data).toMatchObject({
      entityType: 'products',
      resource: '/inventory/products/:id',
      action: 'UPDATE',
      before: { name: 'Old', passwordHash: '[REDACTED]' },
      after: { name: 'New', passwordHash: '[REDACTED]' },
    });
  });

  it('does not use the request body as before state when no record is found', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/inventory/products/${PARAM_ID}`,
      body: { name: 'New' },
      responseBody: { id: PARAM_ID },
      params: { id: PARAM_ID },
    });
    expect(data.before).toBeNull();
  });

  it('discards before state from another tenant', async () => {
    const { data } = await intercept({
      method: 'DELETE',
      url: `/api/v1/inventory/products/${PARAM_ID}`,
      responseBody: { id: PARAM_ID },
      params: { id: PARAM_ID },
      product: { id: PARAM_ID, tenantId: '55555555-5555-4555-8555-555555555555', name: 'Foreign' },
    });
    expect(data.before).toBeNull();
    expect(data.action).toBe('DELETE');
  });

  it('does not audit reads', async () => {
    const { data } = await intercept({ method: 'GET', responseBody: { id: ENTITY_ID } });
    expect(data).toBeUndefined();
  });

  it('loads the real before state for production-entries when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/inventory/production-entries/${PARAM_ID}`,
      body: { name: 'New' },
      responseBody: { id: PARAM_ID, name: 'New' },
      params: { id: PARAM_ID },
      modelMocks: {
        productionEntry: { id: PARAM_ID, tenantId: TENANT_ID, name: 'Old' },
      },
    });
    expect(data).toMatchObject({
      entityType: 'production-entries',
      resource: '/inventory/production-entries/:id',
      action: 'UPDATE',
      before: { name: 'Old' },
    });
  });

  it('loads the real before state for services when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/services/${PARAM_ID}`,
      body: { name: 'New service' },
      responseBody: { id: PARAM_ID, name: 'New service' },
      params: { id: PARAM_ID },
      modelMocks: {
        service: { id: PARAM_ID, tenantId: TENANT_ID, name: 'Old service' },
      },
    });
    expect(data).toMatchObject({
      entityType: 'services',
      resource: '/services/:id',
      action: 'UPDATE',
      before: { name: 'Old service' },
    });
  });

  it('loads the real before state for service-bills when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/services/bills/${PARAM_ID}`,
      body: { amount: 100 },
      responseBody: { id: PARAM_ID, amount: 100 },
      params: { id: PARAM_ID },
      modelMocks: {
        serviceBill: { id: PARAM_ID, tenantId: TENANT_ID, amount: 50 },
      },
    });
    expect(data).toMatchObject({
      entityType: 'bills',
      resource: '/services/bills/:id',
      action: 'UPDATE',
      before: { amount: 50 },
    });
  });

  it('leaves before null for pos/sales while "sales" is not mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/pos/sales/${PARAM_ID}`,
      body: { status: 'pending' },
      responseBody: { id: PARAM_ID, status: 'pending' },
      params: { id: PARAM_ID },
      modelMocks: {
        // Note: 'sales' is not in ENTITY_MODELS yet; this test verifies the
        // fallback behavior when 'sales' is NOT mapped (before = null).
      },
    });
    // When 'sales' is not mapped, before should be null (existing behavior)
    expect(data?.before).toBeNull();
  });

  it('loads the real before state for cash-registers when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/cash-payments/registers/${PARAM_ID}`,
      body: { status: 'pending' },
      responseBody: { id: PARAM_ID, status: 'pending' },
      params: { id: PARAM_ID },
      modelMocks: {
        cashRegister: { id: PARAM_ID, tenantId: TENANT_ID, status: 'active' },
      },
    });
    expect(data).toMatchObject({
      entityType: 'registers',
      resource: '/cash-payments/registers/:id',
      action: 'UPDATE',
      before: { status: 'active' },
    });
  });

  it('loads the real before state for bank-accounts when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/cash-payments/bank-accounts/${PARAM_ID}`,
      body: { iban: 'DE89370400440532013000' },
      responseBody: { id: PARAM_ID, iban: 'DE89370400440532013000' },
      params: { id: PARAM_ID },
      modelMocks: {
        bankAccount: { id: PARAM_ID, tenantId: TENANT_ID, iban: 'DE89370400440532013000' },
      },
    });
    expect(data).toMatchObject({
      entityType: 'bank-accounts',
      resource: '/cash-payments/bank-accounts/:id',
      action: 'UPDATE',
      before: { iban: 'DE89370400440532013000' },
    });
  });

  it('loads the real before state for wallets when entityType is mapped', async () => {
    const { data } = await intercept({
      method: 'PATCH',
      url: `/api/v1/cash-payments/wallets/${PARAM_ID}`,
      body: { currency: 'USD' },
      responseBody: { id: PARAM_ID, currency: 'USD' },
      params: { id: PARAM_ID },
      modelMocks: {
        wallet: { id: PARAM_ID, tenantId: TENANT_ID, currency: 'USD' },
      },
    });
    expect(data).toMatchObject({
      entityType: 'wallets',
      resource: '/cash-payments/wallets/:id',
      action: 'UPDATE',
      before: { currency: 'USD' },
    });
  });
});
