import { getQueueToken } from '@nestjs/bullmq';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { AIProviderResolver } from '@/core/ai-providers/application/ai-provider.resolver';
import { AiNotConfiguredError, AICapability } from '@/core/ai-providers/domain/ai-errors';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { MainGateway } from '@/infrastructure/websocket/main.gateway';
import { ApplyInvoiceScanUseCase } from '@/modules/invoice-ingestion/application/apply-invoice-scan.use-case';
import { CreateInvoiceScanUseCase } from '@/modules/invoice-ingestion/application/create-invoice-scan.use-case';
import { DiscardInvoiceScanUseCase } from '@/modules/invoice-ingestion/application/discard-invoice-scan.use-case';
import { InvoiceNormalizationService } from '@/modules/invoice-ingestion/application/invoice-normalization.service';
import {
  INVOICE_FILES_REPOSITORY,
  InvoiceFileRecord,
  InvoiceFilesRepository,
} from '@/modules/invoice-ingestion/domain/invoice-file.repository.interface';
import { InvoiceScan } from '@/modules/invoice-ingestion/domain/invoice-scan.entity';
import {
  CreateInvoiceScanInput,
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanFilters,
  InvoiceScanRepository,
  UpdateInvoiceScanInput,
} from '@/modules/invoice-ingestion/domain/invoice-scan.repository.interface';
import { VISION_EXTRACTION_ADAPTER } from '@/modules/invoice-ingestion/domain/vision-extraction.adapter';
import { AIProviderVisionAdapter } from '@/modules/invoice-ingestion/infrastructure/ai-provider-vision.adapter';
import { InvoiceStorageService } from '@/modules/invoice-ingestion/infrastructure/invoice-storage.service';
import { InvoiceScanProcessor } from '@/modules/invoice-ingestion/jobs/invoice-scan.processor';
import { NotificationsService } from '@/modules/notifications/application/notifications.service';
import { PurchaseOrderService } from '@/modules/purchasing/application/purchase-order.service';

/**
 * P1 closure: full invoice-ingestion chain without live boundaries.
 *
 * Real application code (create/apply/discard use cases, processor, vision
 * adapter, normalization, idempotency) is wired through a Nest TestingModule;
 * every external boundary is a deterministic in-memory fake:
 * - scan/file repositories (Prisma-shaped, tenant-scoped),
 * - object storage,
 * - BullMQ queue (spied; jobs are driven through the processor by the test),
 * - AIProviderResolver (records tenant resolution; stub vision provider),
 * - Prisma (partner/product matching + idempotency), notifications and WS.
 */

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b'; // no AI provider configured
const USER_ID = 'user-1';

const VALID_INVOICE_EXTRACTION = {
  supplier: { name: 'ACME C.A.', taxId: 'J-12345678', taxIdType: 'RIF', taxIdCountry: 'VE' },
  invoice: { invoiceNumber: 'F-001', issueDate: '2026-12-01', currency: 'VES' },
  totals: { subtotal: 100, taxAmount: 16, total: 116 },
  lines: [{ description: 'SKU-TORN-1', quantity: 2, unitPrice: 50, taxRate: 16, lineTotal: 100 }],
  supplierNote: 'printed at the bottom of the page', // extra key must be preserved
};

/** Tenant-scoped in-memory stand-in for PrismaInvoiceScanRepository. */
class InMemoryInvoiceScansRepository implements InvoiceScanRepository {
  readonly rows = new Map<string, InvoiceScan>();
  private seq = 0;

  private key(tenantId: string, id: string): string {
    return `${tenantId}::${id}`;
  }

  async create(input: CreateInvoiceScanInput): Promise<InvoiceScan> {
    const id = `scan-${++this.seq}`;
    const now = new Date();
    const scan = new InvoiceScan({
      id,
      tenantId: input.tenantId,
      fileId: input.fileId,
      status: 'PENDING',
      sourceType: input.sourceType ?? 'INVOICE',
      provider: null,
      model: null,
      rawExtraction: null,
      normalizedDraft: null,
      confidence: null,
      error: null,
      dedupeKey: input.dedupeKey,
      appliedDocumentId: null,
      createdById: input.createdById,
      createdAt: now,
      updatedAt: now,
    });
    this.rows.set(this.key(input.tenantId, id), scan);
    return scan;
  }

  async findById(tenantId: string, id: string): Promise<InvoiceScan | null> {
    return this.rows.get(this.key(tenantId, id)) ?? null;
  }

  async findByDedupeKey(tenantId: string, dedupeKey: string): Promise<InvoiceScan | null> {
    for (const scan of this.rows.values()) {
      if (scan.data.tenantId === tenantId && scan.data.dedupeKey === dedupeKey) {
        return scan;
      }
    }
    return null;
  }

  async update(tenantId: string, id: string, data: UpdateInvoiceScanInput): Promise<InvoiceScan> {
    const existing = await this.findById(tenantId, id);
    if (!existing) {
      throw new Error(`Invoice scan ${id} not found for tenant ${tenantId}`);
    }
    const patch = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    const updated = new InvoiceScan({
      ...existing.data,
      ...patch,
      updatedAt: new Date(),
    });
    this.rows.set(this.key(tenantId, id), updated);
    return updated;
  }

  async list(
    tenantId: string,
    filters: InvoiceScanFilters,
  ): Promise<{ items: InvoiceScan[]; total: number }> {
    const items = [...this.rows.values()].filter(
      (scan) =>
        scan.data.tenantId === tenantId && (!filters.status || scan.data.status === filters.status),
    );
    return { items, total: items.length };
  }
}

/** Tenant-scoped in-memory stand-in for PrismaInvoiceFilesRepository. */
class InMemoryInvoiceFilesRepository implements InvoiceFilesRepository {
  readonly rows = new Map<string, InvoiceFileRecord>();
  private seq = 0;

  async create(input: Omit<InvoiceFileRecord, 'id' | 'tenantId'> & { tenantId: string }) {
    const id = `file-${++this.seq}`;
    const record: InvoiceFileRecord = { id, ...input };
    this.rows.set(id, record);
    return record;
  }

  async findById(tenantId: string, id: string): Promise<InvoiceFileRecord | null> {
    const record = this.rows.get(id);
    return record && record.tenantId === tenantId ? record : null;
  }
}

interface EnqueuedScanJob {
  name: string;
  data: { scanId: string; tenantId: string };
  opts: Record<string, unknown>;
}

describe('Invoice ingestion P1 flow (integration)', () => {
  let moduleRef: TestingModule;
  let createScan: CreateInvoiceScanUseCase;
  let applyScan: ApplyInvoiceScanUseCase;
  let discardScan: DiscardInvoiceScanUseCase;
  let processor: InvoiceScanProcessor;

  let scansRepo: InMemoryInvoiceScansRepository;
  let filesRepo: InMemoryInvoiceFilesRepository;
  let storageObjects: Map<string, Buffer>;
  let storage: { upload: jest.Mock; download: jest.Mock; delete: jest.Mock };
  let enqueuedJobs: EnqueuedScanJob[];
  let queue: { add: jest.Mock };
  let resolveCalls: Array<[string | null | undefined, AICapability]>;
  let stubProvider: { config: Record<string, unknown>; vision: jest.Mock };
  let resolver: { resolve: jest.Mock };
  let prisma: Record<string, Record<string, jest.Mock>>;
  let purchaseOrders: { create: jest.Mock };
  let notifications: { record: jest.Mock };
  let gateway: { emitToTenant: jest.Mock };

  const pdfFile = (content: string) => ({
    originalName: 'factura.pdf',
    mimeType: 'application/pdf',
    size: Buffer.byteLength(content),
    buffer: Buffer.from(content, 'utf8'),
  });

  /** Drives every job captured by the fake queue through the real processor. */
  const drainQueue = async (): Promise<void> => {
    for (const job of enqueuedJobs.splice(0)) {
      await processor.process({
        data: job.data,
        opts: { attempts: 3 },
        attemptsMade: 0,
      } as unknown as Job<{ scanId: string; tenantId: string }>);
    }
  };

  const rowFor = (tenantId: string, scanId: string): InvoiceScan => {
    const row = scansRepo.rows.get(`${tenantId}::${scanId}`);
    if (!row) throw new Error(`missing scan row ${tenantId}/${scanId}`);
    return row;
  };

  beforeAll(async () => {
    scansRepo = new InMemoryInvoiceScansRepository();
    filesRepo = new InMemoryInvoiceFilesRepository();
    storageObjects = new Map();
    storage = {
      upload: jest
        .fn()
        .mockImplementation(async (tenantId: string, key: string, buffer: Buffer) => {
          storageObjects.set(`${tenantId}::${key}`, buffer);
          return key;
        }),
      download: jest
        .fn()
        .mockImplementation(async (tenantId: string, key: string) =>
          storageObjects.get(`${tenantId}::${key}`),
        ),
      delete: jest.fn().mockImplementation(async (tenantId: string, key: string) => {
        storageObjects.delete(`${tenantId}::${key}`);
      }),
    };

    enqueuedJobs = [];
    queue = {
      add: jest
        .fn()
        .mockImplementation(
          async (name: string, data: EnqueuedScanJob['data'], opts: EnqueuedScanJob['opts']) => {
            enqueuedJobs.push({ name, data, opts });
            return { id: `job-${enqueuedJobs.length}` };
          },
        ),
    };

    resolveCalls = [];
    stubProvider = {
      config: { provider: 'openai-compatible', apiKey: 'test-key', model: 'test-model' },
      vision: jest.fn().mockResolvedValue({
        text: JSON.stringify(VALID_INVOICE_EXTRACTION),
        provider: 'openai-compatible',
        model: 'test-model',
        usage: { totalTokens: 42 },
      }),
    };
    const configuredTenants = new Set([TENANT_A]);
    resolver = {
      resolve: jest.fn().mockImplementation(async (tenantId: string, capability: AICapability) => {
        resolveCalls.push([tenantId, capability]);
        if (!configuredTenants.has(tenantId)) {
          throw new AiNotConfiguredError(
            `AI is not configured: no tenant provider enabled for ${tenantId} and no platform default available`,
          );
        }
        return stubProvider;
      }),
    };

    prisma = {
      partner: { findFirst: jest.fn().mockResolvedValue({ id: 'partner-1' }) },
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product-1' }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'product-1',
            primarySupplierId: 'partner-1',
            name: 'Tornillo',
            baseUnit: 'UNIT',
            purchaseUnit: null,
            conversionFactor: 1,
          },
        ]),
      },
      productSupplier: { findMany: jest.fn().mockResolvedValue([{ productId: 'product-1' }]) },
      tenant: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ baseCurrency: 'VES', defaultWarehouseId: 'wh-1' }),
      },
      warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }) },
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      operationIdempotency: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: { data: unknown }) => data),
        update: jest.fn().mockResolvedValue(undefined),
        deleteMany: jest.fn().mockResolvedValue(undefined),
      },
    };
    purchaseOrders = { create: jest.fn().mockResolvedValue({ id: 'po-1', documentId: 'doc-1' }) };
    notifications = { record: jest.fn().mockResolvedValue(undefined) };
    gateway = { emitToTenant: jest.fn() };

    moduleRef = await Test.createTestingModule({
      providers: [
        CreateInvoiceScanUseCase,
        ApplyInvoiceScanUseCase,
        DiscardInvoiceScanUseCase,
        InvoiceScanProcessor,
        InvoiceNormalizationService,
        OperationIdempotencyService,
        { provide: VISION_EXTRACTION_ADAPTER, useClass: AIProviderVisionAdapter },
        { provide: AIProviderResolver, useValue: resolver },
        { provide: INVOICE_SCANS_REPOSITORY, useValue: scansRepo },
        { provide: INVOICE_FILES_REPOSITORY, useValue: filesRepo },
        { provide: InvoiceStorageService, useValue: storage },
        { provide: getQueueToken('invoice-scan'), useValue: queue },
        { provide: PrismaService, useValue: prisma },
        { provide: PurchaseOrderService, useValue: purchaseOrders },
        { provide: NotificationsService, useValue: notifications },
        { provide: MainGateway, useValue: gateway },
      ],
    }).compile();

    createScan = moduleRef.get(CreateInvoiceScanUseCase);
    applyScan = moduleRef.get(ApplyInvoiceScanUseCase);
    discardScan = moduleRef.get(DiscardInvoiceScanUseCase);
    processor = moduleRef.get(InvoiceScanProcessor);
  });

  it('runs the full happy path: upload → dedupe → enqueue → tenant-resolved extraction → apply', async () => {
    const content = 'invoice-content-happy-path';
    const scan = await createScan.execute({
      tenantId: TENANT_A,
      userId: USER_ID,
      file: pdfFile(content),
    });
    const scanId = scan.data.id;

    expect(scan.data.status).toBe('PENDING');
    expect(scan.data.tenantId).toBe(TENANT_A);
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      'scan',
      { scanId, tenantId: TENANT_A },
      expect.objectContaining({
        jobId: `invoice-scan-${scanId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
      }),
    );

    // Same content re-upload is deduplicated per tenant (SHA-256 dedupeKey).
    const duplicated = await createScan.execute({
      tenantId: TENANT_A,
      userId: USER_ID,
      file: pdfFile(content),
    });
    expect(duplicated.data.id).toBe(scanId);
    expect(queue.add).toHaveBeenCalledTimes(1);

    await drainQueue();

    // The adapter resolved the provider for this tenant + vision capability.
    expect(resolveCalls).toEqual([[TENANT_A, 'vision']]);
    expect(stubProvider.vision).toHaveBeenCalledTimes(1);
    expect(stubProvider.vision).toHaveBeenCalledWith({
      buffer: Buffer.from(content, 'utf8'),
      mimeType: 'application/pdf',
      filename: 'factura.pdf',
    });

    const processed = rowFor(TENANT_A, scanId);
    expect(processed.data.status).toBe('READY_FOR_REVIEW');
    expect(processed.data.provider).toBe('openai-compatible');
    expect(processed.data.model).toBe('test-model');
    expect(processed.data.confidence).toBe(0.9);
    expect(processed.data.error).toBeNull();
    expect(processed.data.rawExtraction).toEqual(VALID_INVOICE_EXTRACTION);
    expect(processed.data.rawExtraction?.supplierNote).toBe('printed at the bottom of the page');

    const draft = processed.data.normalizedDraft as Record<string, any>;
    expect(draft.supplier).toMatchObject({ matchedPartnerId: 'partner-1', matchScore: 1 });
    expect(draft.lines[0]).toMatchObject({
      description: 'SKU-TORN-1',
      matchedProductId: 'product-1',
      matchScore: 1,
      quantity: 2,
      unitPrice: 50,
    });
    expect(draft.warnings).toEqual([]);

    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INVOICE_SCAN_READY', entityId: scanId }),
    );
    expect(gateway.emitToTenant).toHaveBeenCalledWith(TENANT_A, 'invoice-scan.ready', { scanId });

    // Terminal-state idempotency: redelivery of a READY_FOR_REVIEW scan is skipped.
    await processor.process({
      data: { scanId, tenantId: TENANT_A },
      opts: { attempts: 3 },
      attemptsMade: 0,
    } as unknown as Job<{ scanId: string; tenantId: string }>);
    expect(stubProvider.vision).toHaveBeenCalledTimes(1);
    expect(rowFor(TENANT_A, scanId).data.status).toBe('READY_FOR_REVIEW');

    const applied = await applyScan.execute(TENANT_A, scanId, USER_ID);
    expect(applied.purchaseOrderId).toBe('po-1');
    expect(applied.documentId).toBe('doc-1');
    expect(purchaseOrders.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_A,
        createdById: USER_ID,
        vendorId: 'partner-1',
        currency: 'VES',
        status: 'draft',
        subtotal: 100,
        taxAmount: 16,
        total: 116,
      }),
    );

    const appliedRow = rowFor(TENANT_A, scanId);
    expect(appliedRow.data.status).toBe('APPLIED');
    expect(appliedRow.data.appliedDocumentId).toBe('doc-1');

    // Terminal-state idempotency: redelivery of an APPLIED scan is skipped.
    await processor.process({
      data: { scanId, tenantId: TENANT_A },
      opts: { attempts: 3 },
      attemptsMade: 0,
    } as unknown as Job<{ scanId: string; tenantId: string }>);
    expect(stubProvider.vision).toHaveBeenCalledTimes(1);
    expect(rowFor(TENANT_A, scanId).data.status).toBe('APPLIED');
  });

  it('marks an unconfigured tenant scan as FAILED without retries (AiNotConfiguredError)', async () => {
    const scan = await createScan.execute({
      tenantId: TENANT_B,
      userId: USER_ID,
      file: pdfFile('invoice-content-unconfigured-tenant'),
    });
    const scanId = scan.data.id;
    expect(enqueuedJobs).toHaveLength(1);
    expect(enqueuedJobs[0].data).toEqual({ scanId, tenantId: TENANT_B });

    // The job has attempts left, but the typed non-retryable error must not requeue.
    const visionCallsBeforeFailure = stubProvider.vision.mock.calls.length;
    await expect(
      processor.process({
        data: { scanId, tenantId: TENANT_B },
        opts: { attempts: 3 },
        attemptsMade: 0,
      } as unknown as Job<{ scanId: string; tenantId: string }>),
    ).resolves.toBeUndefined();

    expect(resolveCalls).toContainEqual([TENANT_B, 'vision']);
    const failedRow = rowFor(TENANT_B, scanId);
    expect(failedRow.data.status).toBe('FAILED');
    expect(failedRow.data.error).toMatch(/not configured/);
    expect(stubProvider.vision.mock.calls).toHaveLength(visionCallsBeforeFailure);
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INVOICE_SCAN_FAILED', entityId: scanId }),
    );
    expect(gateway.emitToTenant).toHaveBeenCalledWith(TENANT_B, 'invoice-scan.failed', { scanId });
  });

  it('discards a processed scan, keeps it discarded on redelivery, and stays tenant-scoped', async () => {
    const scan = await createScan.execute({
      tenantId: TENANT_A,
      userId: USER_ID,
      file: pdfFile('invoice-content-discard-path'),
    });
    const scanId = scan.data.id;

    await drainQueue();
    expect(rowFor(TENANT_A, scanId).data.status).toBe('READY_FOR_REVIEW');
    const visionCallsBeforeDiscard = stubProvider.vision.mock.calls.length;

    const discarded = await discardScan.execute(TENANT_A, scanId);
    expect(discarded.data.status).toBe('DISCARDED');
    expect(rowFor(TENANT_A, scanId).data.status).toBe('DISCARDED');

    // A PENDING scan cannot be discarded directly.
    const pending = await createScan.execute({
      tenantId: TENANT_A,
      userId: USER_ID,
      file: pdfFile('invoice-content-discard-pending'),
    });
    await expect(discardScan.execute(TENANT_A, pending.data.id)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );

    // Redelivery of the discarded scan is skipped (terminal state).
    await processor.process({
      data: { scanId, tenantId: TENANT_A },
      opts: { attempts: 3 },
      attemptsMade: 0,
    } as unknown as Job<{ scanId: string; tenantId: string }>);
    expect(stubProvider.vision.mock.calls).toHaveLength(visionCallsBeforeDiscard);
    expect(rowFor(TENANT_A, scanId).data.status).toBe('DISCARDED');

    // Tenant scoping: another tenant cannot even see (nor discard) the scan.
    await expect(discardScan.execute(TENANT_B, scanId)).rejects.toBeInstanceOf(NotFoundException);
  });
});
