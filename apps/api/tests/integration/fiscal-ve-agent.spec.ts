import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { PrepareFiscalDocumentUseCase } from '@/modules/fiscal/application/prepare-fiscal-document.use-case';
import { SubmitFiscalDocumentUseCase } from '@/modules/fiscal/application/submit-fiscal-document.use-case';
import { FISCAL_DOCUMENT_REPOSITORY } from '@/modules/fiscal/domain/fiscal-document.repository.interface';
import { FiscalDriverRegistry } from '@/modules/fiscal/domain/fiscal-driver.interface';
import { VeAgentLanGateway } from '@/modules/fiscal/infrastructure/drivers/ve-agent-lan.gateway';
import { VeFiscalPrinterDriver } from '@/modules/fiscal/infrastructure/drivers/ve-printer.fiscal-driver';
import { PurchasingOutboxProcessor } from '@/modules/purchasing/application/purchasing-outbox.processor';

import { createTestApp, seedTestData, cleanupTestData, type TestSeed } from '../helpers/test-setup';
import { startVeAgentStub } from '../helpers/ve-agent-stub';

describe('VE fiscal agent LAN integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seed: TestSeed;
  const originalUrl = process.env.VE_FISCAL_AGENT_URL;
  const originalKey = process.env.VE_FISCAL_AGENT_KEY;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    seed = await seedTestData(app);
  });

  afterAll(async () => {
    process.env.VE_FISCAL_AGENT_URL = originalUrl;
    process.env.VE_FISCAL_AGENT_KEY = originalKey;
    await prisma.outboxEvent.deleteMany({ where: { tenantId: seed.tenantId } });
    await prisma.fiscalArtifact.deleteMany({ where: { tenantId: seed.tenantId } });
    await prisma.fiscalDocument.deleteMany({ where: { tenantId: seed.tenantId } });
    await cleanupTestData(app, seed);
    await app.close();
  });

  it('prepares, submits through HTTP agent, persists artifacts and projects SalesInvoice', async () => {
    const stub = await startVeAgentStub();
    process.env.VE_FISCAL_AGENT_URL = stub.baseUrl;
    process.env.VE_FISCAL_AGENT_KEY = 'dev_ve_agent_key_001';

    try {
      const uid = randomUUID();
      await prisma.tenant.update({
        where: { id: seed.tenantId },
        data: { country: 'VE', fiscalDriverKey: 've_maquina' },
      });
      const client = await prisma.client.create({
        data: {
          tenantId: seed.tenantId,
          documentId: `CLI-${uid}`,
          identificationType: 'RIF_VE',
          legalName: 'Cliente VE',
          taxId: `J-${uid.slice(0, 8)}`,
        },
      });
      const document = await prisma.document.create({
        data: {
          tenantId: seed.tenantId,
          documentType: 'sales_invoice',
          documentNumber: `INV-VE-${uid}`,
          createdById: seed.userId,
          subtotal: 100,
          discountTotal: 0,
          taxTotal: 16,
          grandTotal: 116,
          currency: 'VES',
        },
      });
      const invoice = await prisma.salesInvoice.create({
        data: {
          tenantId: seed.tenantId,
          documentId: document.id,
          clientId: client.id,
          currency: 'VES',
        },
      });

      const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
      const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
        documentId: document.id,
        tenantId: seed.tenantId,
      });
      expect(prepared.driverKey).toBe('ve_maquina');

      const registry = new FiscalDriverRegistry();
      registry.register(new VeFiscalPrinterDriver('ve_maquina', new VeAgentLanGateway()));
      const submitted = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });
      expect(submitted).toMatchObject({
        status: 'AUTHORIZED',
        fiscalNumber: '00004512',
        controlNumber: '00-00004512',
      });

      const stored = await prisma.fiscalDocument.findUniqueOrThrow({
        where: { id: prepared.id },
        include: { artifacts: true },
      });
      expect(stored.artifacts.map((a) => a.kind).sort()).toEqual([
        'VE_AGENT_REQUEST',
        'VE_AGENT_RESPONSE',
      ]);
      const responseArtifact = stored.artifacts.find((a) => a.kind === 'VE_AGENT_RESPONSE');
      expect(responseArtifact?.metadata).toMatchObject({
        printerSerial: 'Z1B8099999',
        fiscalDocumentNumber: '00004512',
        controlNumber: '00-00004512',
        zReportNumber: '0142',
      });

      const projected = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
      expect(projected).toMatchObject({
        fiscalStatus: 'posted',
        fiscalNumber: '00004512',
      });

      const emitted: string[] = [];
      app.get(EventEmitter2).on('fiscal.document.authorized', (event: { eventType: string }) => {
        emitted.push(event.eventType);
      });
      await app.get(PurchasingOutboxProcessor).processPending(500);
      expect(emitted).toContain('fiscal.document.authorized');

      const post = stub.requests.find((r) => r.path === '/v1/fiscal/documents');
      expect(post?.headers['x-idempotency-key']).toBe(`fiscal:${document.id}`);
    } finally {
      await stub.close();
    }
  });

  it('replays authorized response when agent returns 409 for same idempotency key', async () => {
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
    try {
      const gateway = new VeAgentLanGateway();
      const payload = {
        schemaVersion: 1,
        tenantId: seed.tenantId,
        documentId: 'doc-1',
        documentNumber: 'FAC-1',
        documentType: 'sales_invoice',
        issuedAt: new Date().toISOString(),
        branchId: null,
        issuer: { countryCode: 'VE', taxId: 'J1', legalName: 'A' },
        recipient: {
          taxId: 'J2',
          identificationType: 'RIF_VE',
          legalName: 'B',
          contributorType: null,
        },
        currency: 'VES',
        exchangeRate: 1,
        currencyDecimals: 2,
        lines: [],
        taxes: [],
        totals: {
          subtotal: 0,
          exemptTotal: 0,
          nonTaxableTotal: 0,
          taxTotal: 0,
          transactionTaxTotal: 0,
          grandTotal: 0,
        },
        previousDocument: null,
        idempotencyKey: 'same-op',
      };
      const first = await gateway.print(payload as never, 'same-op');
      const second = await gateway.print(payload as never, 'same-op');
      expect(first).toMatchObject({ authorized: true, fiscalNumber: '00004512' });
      expect(second).toMatchObject({ authorized: true, fiscalNumber: '00004512' });
      const posts = stub.requests.filter((r) => r.path === '/v1/fiscal/documents');
      expect(posts).toHaveLength(2);
    } finally {
      await stub.close();
    }
  });

  it('keeps 409 as error when payload is not a valid authorized replay', async () => {
    const stub = await startVeAgentStub({
      conflictStatus: 409,
      conflictBody: { status: 'REJECTED', error: 'payload mismatch' },
    });
    process.env.VE_FISCAL_AGENT_URL = stub.baseUrl;
    process.env.VE_FISCAL_AGENT_KEY = 'dev_ve_agent_key_001';
    try {
      const gateway = new VeAgentLanGateway();
      const payload = {
        schemaVersion: 1,
        tenantId: seed.tenantId,
        documentId: 'doc-2',
        documentNumber: 'FAC-2',
        documentType: 'sales_invoice',
        issuedAt: new Date().toISOString(),
        branchId: null,
        issuer: { countryCode: 'VE', taxId: 'J1', legalName: 'A' },
        recipient: {
          taxId: 'J2',
          identificationType: 'RIF_VE',
          legalName: 'B',
          contributorType: null,
        },
        currency: 'VES',
        exchangeRate: 1,
        currencyDecimals: 2,
        lines: [],
        taxes: [],
        totals: {
          subtotal: 0,
          exemptTotal: 0,
          nonTaxableTotal: 0,
          taxTotal: 0,
          transactionTaxTotal: 0,
          grandTotal: 0,
        },
        previousDocument: null,
        idempotencyKey: 'conflict-op',
      };
      await gateway.print(payload as never, 'conflict-op');
      await expect(gateway.print(payload as never, 'conflict-op')).rejects.toMatchObject({
        status: 409,
      });
    } finally {
      await stub.close();
    }
  });
});
