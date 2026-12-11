import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CheckFiscalDocumentStatusUseCase } from '@/modules/fiscal/application/check-fiscal-document-status.use-case';
import { PrepareFiscalDocumentUseCase } from '@/modules/fiscal/application/prepare-fiscal-document.use-case';
import { SubmitFiscalDocumentUseCase } from '@/modules/fiscal/application/submit-fiscal-document.use-case';
import { FISCAL_DOCUMENT_REPOSITORY } from '@/modules/fiscal/domain/fiscal-document.repository.interface';
import { FiscalDriverRegistry } from '@/modules/fiscal/domain/fiscal-driver.interface';
import { CoDianFiscalDriver } from '@/modules/fiscal/infrastructure/drivers/co-dian.fiscal-driver';
import { DianGatewayService } from '@/modules/fiscal/infrastructure/drivers/dian/dian-gateway.service';
import { NoopDianSigner } from '@/modules/fiscal/infrastructure/drivers/dian/noop.dian-signer';

import { startDianSoapStub } from '../helpers/dian-soap-stub';
import { createTestApp, seedTestData, cleanupTestData, type TestSeed } from '../helpers/test-setup';

describe('CO DIAN SOAP integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seed: TestSeed;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    seed = await seedTestData(app);
  });

  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { tenantId: seed.tenantId } });
    await prisma.fiscalArtifact.deleteMany({ where: { tenantId: seed.tenantId } });
    await prisma.fiscalDocument.deleteMany({ where: { tenantId: seed.tenantId } });
    await cleanupTestData(app, seed);
    await app.close();
  });

  async function createCoInvoice() {
    const uid = randomUUID();
    await prisma.tenant.update({
      where: { id: seed.tenantId },
      data: { country: 'CO', fiscalDriverKey: 'co_dian' },
    });
    const client = await prisma.client.create({
      data: {
        tenantId: seed.tenantId,
        documentId: `CLI-${uid}`,
        identificationType: 'NIT_CO',
        legalName: 'Cliente CO',
        taxId: `900${uid.replace(/\D/g, '').slice(0, 6)}`,
      },
    });
    const document = await prisma.document.create({
      data: {
        tenantId: seed.tenantId,
        documentType: 'sales_invoice',
        documentNumber: `SETP-${uid.slice(0, 8)}`,
        createdById: seed.userId,
        subtotal: 100,
        discountTotal: 0,
        taxTotal: 19,
        grandTotal: 119,
        currency: 'COP',
      },
    });
    await prisma.documentLine.create({
      data: {
        documentId: document.id,
        lineNumber: 1,
        description: 'Servicio',
        quantity: 1,
        unitPrice: 100,
        discountAmount: 0,
        taxAmount: 19,
        lineTotal: 119,
        taxRate: 19,
      },
    });
    const invoice = await prisma.salesInvoice.create({
      data: {
        tenantId: seed.tenantId,
        documentId: document.id,
        clientId: client.id,
        currency: 'COP',
      },
    });
    await prisma.invoiceTaxDetail.create({
      data: {
        tenantId: seed.tenantId,
        invoiceId: invoice.id,
        taxType: 'IVA_DEBIT',
        baseImponible: 100,
        percentage: 19,
        amount: 19,
        isWithholding: false,
      },
    });
    return document;
  }

  it('submits signed zip via SendBillSync stub and persists signed XML + ApplicationResponse artifacts', async () => {
    const stub = await startDianSoapStub({
      accepted: true,
      applicationResponseXml: '<ApplicationResponse>ACEPTADO</ApplicationResponse>',
    });
    try {
      const document = await createCoInvoice();
      const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
      const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
        documentId: document.id,
        tenantId: seed.tenantId,
      });
      const gateway = new DianGatewayService(
        {
          technicalKey: 'TEST_TECHNICAL_KEY',
          profileExecutionId: '2',
          qrBaseUrl: 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=',
          endpointUrl: stub.baseUrl,
        },
        new NoopDianSigner(),
      );
      const registry = new FiscalDriverRegistry();
      registry.register(new CoDianFiscalDriver(gateway));

      const submitted = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });

      expect(submitted.status).toBe('AUTHORIZED');
      expect(submitted.cufe).toMatch(/^[a-f0-9]{96}$/);
      expect(stub.requests[0].soapAction).toContain('SendBillSync');
      expect(stub.requests[0].fileName).toContain('.zip');

      const stored = await prisma.fiscalDocument.findUniqueOrThrow({
        where: { id: prepared.id },
        include: { artifacts: true },
      });
      const kinds = stored.artifacts.map((a) => a.kind).sort();
      expect(kinds).toEqual([
        'DIAN_APPLICATION_RESPONSE',
        'DIAN_ATTACHED_DOCUMENT',
        'DIAN_SIGNED_XML',
      ]);
      expect(
        stored.artifacts.find((a) => a.kind === 'DIAN_APPLICATION_RESPONSE')?.content,
      ).toContain('ACEPTADO');
      expect(stored.artifacts.find((a) => a.kind === 'DIAN_ATTACHED_DOCUMENT')?.content).toContain(
        '<AttachedDocument',
      );
    } finally {
      await stub.close();
    }
  });

  it('maps DIAN business rejection to FAILED', async () => {
    const stub = await startDianSoapStub({
      accepted: false,
      statusCode: '99',
      statusDescription: 'Regla: NIT inválido',
    });
    try {
      const document = await createCoInvoice();
      const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
      const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
        documentId: document.id,
        tenantId: seed.tenantId,
      });
      const gateway = new DianGatewayService(
        {
          technicalKey: 'TEST_TECHNICAL_KEY',
          profileExecutionId: '2',
          qrBaseUrl: 'https://q/',
          endpointUrl: stub.baseUrl,
        },
        new NoopDianSigner(),
      );
      const registry = new FiscalDriverRegistry();
      registry.register(new CoDianFiscalDriver(gateway));

      const result = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });
      expect(result.status).toBe('FAILED');
      expect(result.lastError).toContain('NIT inválido');

      const stored = await prisma.fiscalDocument.findUniqueOrThrow({ where: { id: prepared.id } });
      expect(stored.status).toBe('FAILED');
    } finally {
      await stub.close();
    }
  });

  it('handles SendTestSetAsync trackId and transitions to AUTHORIZED on GetStatus', async () => {
    const stub = await startDianSoapStub({
      asyncTrackId: 'TRACK-123',
      statusAccepted: true,
      statusApplicationResponseXml: '<ApplicationResponse>ASYNC_OK</ApplicationResponse>',
    });
    try {
      const document = await createCoInvoice();
      const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
      const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
        documentId: document.id,
        tenantId: seed.tenantId,
      });
      const gateway = new DianGatewayService(
        {
          technicalKey: 'TEST_TECHNICAL_KEY',
          profileExecutionId: '2',
          testSetId: 'TS-1',
          qrBaseUrl: 'https://q/',
          endpointUrl: stub.baseUrl,
        },
        new NoopDianSigner(),
      );
      const registry = new FiscalDriverRegistry();
      registry.register(new CoDianFiscalDriver(gateway));

      const submitted = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });
      expect(submitted.status).toBe('SUBMITTED');
      expect(submitted.metadata?.trackId).toBe('TRACK-123');
      expect(stub.requests[0].soapAction).toContain('SendTestSetAsync');

      const checked = await new CheckFiscalDocumentStatusUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });
      expect(checked.status).toBe('AUTHORIZED');
      expect(
        stub.requests.some((r) => r.soapAction?.includes('GetStatus') && r.trackId === 'TRACK-123'),
      ).toBe(true);
    } finally {
      await stub.close();
    }
  });

  it('emits retryable_failed event on transient DIAN transport failure', async () => {
    const stub = await startDianSoapStub({ failHttpStatus: 503 });
    try {
      const document = await createCoInvoice();
      const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
      const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
        documentId: document.id,
        tenantId: seed.tenantId,
      });
      const gateway = new DianGatewayService(
        {
          technicalKey: 'TEST_TECHNICAL_KEY',
          profileExecutionId: '2',
          qrBaseUrl: 'https://q/',
          endpointUrl: stub.baseUrl,
        },
        new NoopDianSigner(),
      );
      const registry = new FiscalDriverRegistry();
      registry.register(new CoDianFiscalDriver(gateway));

      const result = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
        fiscalDocumentId: prepared.id,
        tenantId: seed.tenantId,
        actorId: seed.userId,
      });
      expect(result.status).toBe('FAILED');
      const events = await prisma.outboxEvent.findMany({
        where: { aggregateId: prepared.id },
        orderBy: { dedupeKey: 'asc' },
      });
      expect(events.map((e) => e.eventType)).toContain('fiscal.document.retryable_failed');
    } finally {
      await stub.close();
    }
  });
});
