import { ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  PRODUCTION_REPOSITORY,
  ProductionRepository,
} from '../domain/production.repository.interface';
import {
  ProductionCostEstimateSource,
  ProductionEntry,
  ProductionEntryData,
  ProductionEntryKind,
  calculateOutputUnitCost,
} from '../domain/production-entry.entity';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';

@Injectable()
export class ProductionEntryService {
  constructor(
    @Inject(PRODUCTION_REPOSITORY) private readonly repo: ProductionRepository,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async create(data: {
    tenantId: string;
    warehouseId: string;
    kind: ProductionEntryKind;
    notes?: string | null;
    batchCode?: string | null;
    reasonNote?: string | null;
    operationKey?: string | null;
    operationId?: string;
    lines: Array<{
      productId: string;
      quantity: number;
      unitCost?: number;
      costEstimateSource?: ProductionCostEstimateSource | null;
      approvedByUserId?: string | null;
    }>;
  }) {
    const { operationId, ...payload } = data;
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'production.entry.create',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload(payload),
          }
        : null;
    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        const found = await this.repo.findById(data.tenantId, resultRef);
        if (found) return found;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    let weightedCost: number | null = null;
    if (data.kind === ProductionEntryKind.OUTPUT && data.batchCode) {
      const batchEntries = (await this.repo.findAll(data.tenantId)) ?? [];
      const inputs = batchEntries
        .filter(
          (candidate) =>
            candidate.batchCode === data.batchCode &&
            candidate.kind === ProductionEntryKind.CONSUMPTION &&
            candidate.status === 'POSTED',
        )
        .flatMap((candidate) => candidate.lines);
      if (inputs.length) {
        const outputQuantity = data.lines.reduce((sum, line) => sum + line.quantity, 0);
        weightedCost = calculateOutputUnitCost(inputs, outputQuantity);
      }
    }

    const entry = ProductionEntry.create({
      id: randomUUID(),
      tenantId: data.tenantId,
      warehouseId: data.warehouseId,
      kind: data.kind,
      status: 'DRAFT',
      notes: data.notes ?? null,
      batchCode: data.batchCode ?? null,
      reasonNote: data.reasonNote ?? null,
      operationKey: data.operationKey ?? null,
      lines: data.lines.map((line) => ({
        id: randomUUID(),
        productId: line.productId,
        quantity: line.quantity,
        unitCost: weightedCost ?? line.unitCost ?? 0,
        costEstimateSource:
          weightedCost !== null ? 'CONSUMPTION_WEIGHTED' : (line.costEstimateSource ?? null),
        approvedByUserId: line.approvedByUserId ?? null,
      })),
    });
    const created = await this.repo.create(entry.props);
    if (claim) await this.idempotency!.complete(claim, created.id);
    return created;
  }

  async findAll(tenantId: string) {
    return this.repo.findAll(tenantId);
  }

  async findById(tenantId: string, id: string) {
    const entry = await this.repo.findById(tenantId, id);
    if (!entry) throw new NotFoundException('Production entry not found');
    return entry;
  }

  async post(tenantId: string, id: string, userId?: string) {
    return this.repo.post(tenantId, id, userId);
  }

  async cancel(tenantId: string, id: string) {
    return this.repo.cancel(tenantId, id);
  }
}
