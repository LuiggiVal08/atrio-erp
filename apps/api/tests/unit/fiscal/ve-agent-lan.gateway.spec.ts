import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import { VeAgentLanGateway } from '@/modules/fiscal/infrastructure/drivers/ve-agent-lan.gateway';

import { startVeAgentStub } from '../../helpers/ve-agent-stub';

const payload = {
  schemaVersion: 1,
  tenantId: 'tenant-1',
  documentId: 'document-1',
  documentNumber: 'FAC-000124',
  documentType: 'sales_invoice',
  issuedAt: '2026-11-30T08:50:00-04:00',
  branchId: null,
  issuer: { countryCode: 'VE', taxId: 'J-00000000-0', legalName: 'Atrio' },
  recipient: {
    taxId: 'J-40123456-7',
    identificationType: 'RIF_VE',
    legalName: 'Cliente',
    contributorType: null,
  },
  currency: 'VES',
  exchangeRate: 46.5,
  currencyDecimals: 2,
  lines: [
    {
      lineNumber: 1,
      description: 'Servicio',
      quantity: 1,
      unitPrice: 100,
      taxRate: 16,
      taxCode: 'G',
      taxLocalCode: 'G',
      discountAmount: 0,
      taxAmount: 16,
      lineTotal: 116,
      taxLiability: 'GRAVADO',
    },
  ],
  taxes: [],
  totals: {
    subtotal: 100,
    exemptTotal: 0,
    nonTaxableTotal: 0,
    taxTotal: 16,
    transactionTaxTotal: 0,
    grandTotal: 116,
  },
  previousDocument: null,
  idempotencyKey: 'op-1',
} as CanonicalFiscalPayload;

describe('VeAgentLanGateway', () => {
  const originalUrl = process.env.VE_FISCAL_AGENT_URL;
  const originalKey = process.env.VE_FISCAL_AGENT_KEY;

  afterEach(() => {
    process.env.VE_FISCAL_AGENT_URL = originalUrl;
    process.env.VE_FISCAL_AGENT_KEY = originalKey;
  });

  it('maps canonical payload and returns request/response artifacts', async () => {
    const stub = await startVeAgentStub();
    process.env.VE_FISCAL_AGENT_URL = stub.baseUrl;
    process.env.VE_FISCAL_AGENT_KEY = 'dev_ve_agent_key_001';
    const gateway = new VeAgentLanGateway();

    try {
      const result = await gateway.print(payload, 'op-1');
      expect(result).toMatchObject({
        authorized: true,
        fiscalNumber: '00004512',
        controlNumber: '00-00004512',
      });
      expect(result.artifacts?.map((a) => a.kind)).toEqual([
        'VE_AGENT_REQUEST',
        'VE_AGENT_RESPONSE',
      ]);
      const post = stub.requests.find((r) => r.path === '/v1/fiscal/documents');
      expect(post?.headers['x-fiscal-agent-key']).toBe('dev_ve_agent_key_001');
      expect(post?.headers['x-idempotency-key']).toBe('op-1');
      expect(post?.body).toMatchObject({
        operationId: 'op-1',
        documentType: 'INVOICE',
        internalNumber: 'FAC-000124',
        customer: { taxId: 'J-40123456-7' },
      });
    } finally {
      await stub.close();
    }
  });

  it('treats 409 with same idempotency key and valid authorized payload as replay', async () => {
    const replay = {
      status: 'AUTHORIZED',
      printerSerial: 'Z1B8099999',
      fiscalDocumentNumber: '00004512',
      controlNumber: '00-00004512',
      zReportNumber: '0142',
    };
    const stub = await startVeAgentStub({ conflictStatus: 409, conflictBody: replay });
    process.env.VE_FISCAL_AGENT_URL = stub.baseUrl;
    process.env.VE_FISCAL_AGENT_KEY = 'dev_ve_agent_key_001';
    const gateway = new VeAgentLanGateway();

    try {
      await gateway.print(payload, 'op-1');
      const result = await gateway.print(payload, 'op-1');
      expect(result).toMatchObject({
        authorized: true,
        fiscalNumber: '00004512',
        controlNumber: '00-00004512',
      });
      const posts = stub.requests.filter((r) => r.path === '/v1/fiscal/documents');
      expect(posts).toHaveLength(2);
    } finally {
      await stub.close();
    }
  });

  it('keeps 409 as error when replay payload is invalid or not authorized', async () => {
    const stub = await startVeAgentStub({
      conflictStatus: 409,
      conflictBody: { status: 'CONFLICT', error: 'payload mismatch' },
    });
    process.env.VE_FISCAL_AGENT_URL = stub.baseUrl;
    process.env.VE_FISCAL_AGENT_KEY = 'dev_ve_agent_key_001';
    const gateway = new VeAgentLanGateway();

    try {
      await gateway.print(payload, 'op-1');
      await expect(gateway.print(payload, 'op-1')).rejects.toMatchObject({ status: 409 });
    } finally {
      await stub.close();
    }
  });

  it('surfaces 503 for transport failures', async () => {
    process.env.VE_FISCAL_AGENT_URL = 'http://127.0.0.1:1';
    const gateway = new VeAgentLanGateway();
    await expect(gateway.print(payload, 'op-1')).rejects.toMatchObject({ status: 503 });
  });
});
