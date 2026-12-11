import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { PrepareFiscalDocumentUseCase } from '@/modules/fiscal/application/prepare-fiscal-document.use-case';
import { SubmitFiscalDocumentUseCase } from '@/modules/fiscal/application/submit-fiscal-document.use-case';
import { FISCAL_DOCUMENT_REPOSITORY } from '@/modules/fiscal/domain/fiscal-document.repository.interface';
import { FiscalDriverRegistry } from '@/modules/fiscal/domain/fiscal-driver.interface';
import { CoDianFiscalDriver } from '@/modules/fiscal/infrastructure/drivers/co-dian.fiscal-driver';
import { PurchasingOutboxProcessor } from '@/modules/purchasing/application/purchasing-outbox.processor';

import { createTestApp, seedTestData, cleanupTestData, type TestSeed } from '../helpers/test-setup';

describe('Fiscal core integration', () => {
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

  it('persists the frozen snapshot, artifacts, projection and outbox events', async () => {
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
        legalName: 'Cliente Integración',
        taxId: `900-${uid.slice(0, 8)}`,
      },
    });
    const document = await prisma.document.create({
      data: {
        tenantId: seed.tenantId,
        documentType: 'sales_invoice',
        documentNumber: `INV-IT-${uid}`,
        createdById: seed.userId,
        subtotal: 1000,
        discountTotal: 0,
        taxTotal: 190,
        grandTotal: 1190,
        currency: 'COP',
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

    const repository = app.get(FISCAL_DOCUMENT_REPOSITORY);
    const prepared = await new PrepareFiscalDocumentUseCase(repository).execute({
      documentId: document.id,
      tenantId: seed.tenantId,
    });
    expect(prepared.driverKey).toBe('co_dian');
    expect(prepared.canonicalHash).toMatch(/^[a-f0-9]{64}$/);

    const registry = new FiscalDriverRegistry();
    registry.register(
      new CoDianFiscalDriver({
        submit: async () => ({
          accepted: true,
          cufe: 'CUFE-INTEGRATION',
          qrPayload: 'QR-INTEGRATION',
          xml: '<SignedInvoice/>',
          applicationResponseXml: '<ApplicationResponse/>',
        }),
      }),
    );
    const submitted = await new SubmitFiscalDocumentUseCase(repository, registry).execute({
      fiscalDocumentId: prepared.id,
      tenantId: seed.tenantId,
      actorId: seed.userId,
    });
    expect(submitted).toMatchObject({ status: 'AUTHORIZED', cufe: 'CUFE-INTEGRATION' });

    const stored = await prisma.fiscalDocument.findUniqueOrThrow({
      where: { id: prepared.id },
      include: { artifacts: true },
    });
    expect(stored.canonicalHash).toBe(prepared.canonicalHash);
    expect(stored.operationId).toBe(`fiscal:${document.id}`);
    expect(stored.artifacts).toEqual([
      expect.objectContaining({ kind: 'DIAN_SIGNED_XML', content: '<SignedInvoice/>' }),
      expect.objectContaining({
        kind: 'DIAN_APPLICATION_RESPONSE',
        content: '<ApplicationResponse/>',
      }),
    ]);

    const projected = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(projected).toMatchObject({ fiscalStatus: 'posted', cufe: 'CUFE-INTEGRATION' });

    const emitted: string[] = [];
    app.get(EventEmitter2).on('fiscal.document.authorized', (event: { eventType: string }) => {
      emitted.push(event.eventType);
    });
    const result = await app.get(PurchasingOutboxProcessor).processPending(500);
    expect(result.processed).toBeGreaterThan(0);
    expect(emitted).toContain('fiscal.document.authorized');

    const events = await prisma.outboxEvent.findMany({
      where: { aggregateId: prepared.id },
      orderBy: { dedupeKey: 'asc' },
    });
    expect(events.map((event) => event.eventType)).toEqual(
      expect.arrayContaining(['fiscal.document.prepared', 'fiscal.document.authorized']),
    );
    expect(events.every((event) => event.status === 'processed')).toBe(true);
  });

  it('enforces unique (tenant, idempotencyKey), (tenant, documentId) and (tenant, driver, operationId)', async () => {
    const document = await prisma.document.findFirstOrThrow({
      where: { tenantId: seed.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const stored = await prisma.fiscalDocument.findUniqueOrThrow({
      where: { tenantId_documentId: { tenantId: seed.tenantId, documentId: document.id } },
    });

    await expect(
      prisma.fiscalDocument.create({
        data: {
          tenantId: seed.tenantId,
          documentId: stored.documentId,
          countryCode: 'CO',
          driverKey: 'co_dian',
          canonicalPayload: {},
          canonicalHash: stored.canonicalHash,
          schemaVersion: 1,
          idempotencyKey: `duplicate-${randomUUID()}`,
          operationId: randomUUID(),
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.fiscalDocument.create({
        data: {
          tenantId: seed.tenantId,
          documentId: randomUUID(),
          countryCode: 'CO',
          driverKey: stored.driverKey,
          canonicalPayload: {},
          canonicalHash: stored.canonicalHash,
          schemaVersion: 1,
          idempotencyKey: `op-${randomUUID()}`,
          operationId: stored.operationId,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.fiscalDocument.create({
        data: {
          tenantId: seed.tenantId,
          documentId: stored.documentId,
          countryCode: 'CO',
          driverKey: 'co_dian',
          canonicalPayload: {},
          canonicalHash: stored.canonicalHash,
          schemaVersion: 1,
          idempotencyKey: `duplicate-${randomUUID()}`,
          operationId: randomUUID(),
        },
      }),
    ).rejects.toThrow();
  });
});
