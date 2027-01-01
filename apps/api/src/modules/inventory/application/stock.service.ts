import { randomUUID } from 'node:crypto';

import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { RedisService } from '@/infrastructure/redis/redis.service';

import {
  InventoryRepository,
  MovementFilter,
  StockAdjustmentInput,
  StockLotFilter,
} from '../domain/inventory.repository.interface';

const POS_RESERVATION_PREFIX = 'pos:stock-reservation:';
const POS_RESERVATION_SESSION_PREFIX = 'pos:stock-reservation-session:';
const DEFAULT_RESERVATION_TTL_MINUTES = 15;

export interface PosStockReservationRecord {
  id: string;
  tenantId: string;
  productId: string;
  warehouseId: string;
  posSessionId: string | null;
  quantity: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class StockService {
  constructor(
    @Inject('InventoryRepository') private readonly repo: InventoryRepository,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async getBalance(tenantId: string, productId: string, warehouseId: string) {
    await this.ensureResources(tenantId, productId, warehouseId);
    if (typeof (this.repo as any).getBalanceWithInTransit === 'function') {
      return (this.repo as any).getBalanceWithInTransit(tenantId, productId, warehouseId);
    }
    const stock = await this.repo.getStock(productId, warehouseId, tenantId);
    const quantity = stock?.quantity ?? 0;
    const committedQuantity = stock?.committedQuantity ?? 0;
    return {
      productId,
      warehouseId,
      quantity,
      committedQuantity,
      availableQuantity: Math.max(0, quantity - committedQuantity),
      inTransit: 0,
    };
  }

  async adjust(data: StockAdjustmentInput) {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    if (!Number.isFinite(data.quantity) || data.quantity <= 0)
      throw new BadRequestException('Quantity must be positive and finite');
    if (!['in', 'out'].includes(data.type))
      throw new BadRequestException('Invalid adjustment type');
    if (
      data.expirationDate !== undefined &&
      (!data.expirationDate || !Number.isFinite(Date.parse(data.expirationDate)))
    )
      throw new BadRequestException('Invalid expiration date');
    if (
      data.expectedQuantity !== undefined &&
      (!Number.isFinite(data.expectedQuantity) || data.expectedQuantity < 0)
    )
      throw new BadRequestException('Expected quantity must be nonnegative and finite');
    if (data.operationId !== undefined && !data.operationId.trim())
      throw new BadRequestException('Operation ID cannot be blank');

    const operationId = data.operationId?.trim();
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'inventory.adjust',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId: data.tenantId,
              productId: data.productId,
              warehouseId: data.warehouseId,
              type: data.type,
              quantity: data.quantity,
              reason: data.reason ?? null,
              referenceType: data.referenceType ?? null,
              referenceId: data.referenceId ?? null,
              lotNumber: data.lotNumber ?? null,
              serialNumber: data.serialNumber ?? null,
              expirationDate: data.expirationDate ?? null,
              expectedQuantity: data.expectedQuantity ?? null,
            }),
          }
        : null;

    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) {
          throw new ConflictException('operationId is still being processed');
        }
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    try {
      // No legacy fallback: separate balance/lot/movement writes are unsafe.
      const result = await this.repo.adjustStockAtomic(data);
      if (claim) {
        await this.idempotency!.complete(claim, JSON.stringify(result));
      }
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async getMovements(tenantId: string, productId: string, warehouseId: string) {
    await this.ensureResources(tenantId, productId, warehouseId);
    return this.repo.findMovements(productId, warehouseId, tenantId);
  }

  async getBalances(tenantId: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.repo.findStockBalances(tenantId);
  }

  async getAllMovements(tenantId: string, filter?: MovementFilter) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.repo.findAllMovements(tenantId, filter);
  }

  async getAllStockLots(tenantId: string, filter?: StockLotFilter) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.repo.findAllStockLots(tenantId, filter);
  }

  async getStockLot(tenantId: string, id: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const lot = await this.repo.findStockLotById(tenantId, id);
    if (!lot) throw new NotFoundException('Stock lot not found');
    return lot;
  }

  async getAvailableQuantity(tenantId: string, productId: string, warehouseId: string) {
    await this.ensureResources(tenantId, productId, warehouseId);
    const stock = await this.repo.getStock(productId, warehouseId, tenantId);
    const quantity = Number(stock?.quantity ?? 0);
    const committedQuantity = Number(stock?.committedQuantity ?? 0);
    return {
      productId,
      warehouseId,
      quantity,
      committedQuantity,
      availableQuantity: Math.max(0, quantity - committedQuantity),
    };
  }

  async reserveStock(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    posSessionId: string | null;
    quantity: number;
    ttlMinutes?: number;
  }): Promise<PosStockReservationRecord> {
    await this.ensureResources(data.tenantId, data.productId, data.warehouseId);
    const quantity = this.parsePositiveQuantity(data.quantity);
    const ttlMinutes = this.normalizeTtlMinutes(data.ttlMinutes);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);

    // POS cart sends incremental reserves (qty=1) while keeping a single line reservation.
    // Upsert by session+product+warehouse to avoid leaking committed stock when frontend overwrites reservationId.
    if (data.posSessionId) {
      const existing = await this.findSessionProductReservation(
        data.tenantId,
        data.posSessionId,
        data.productId,
        data.warehouseId,
      );
      if (existing) {
        await this.repo.reserveStock({
          tenantId: data.tenantId,
          productId: data.productId,
          warehouseId: data.warehouseId,
          quantity,
        });
        const updated: PosStockReservationRecord = {
          ...existing,
          quantity: Number(existing.quantity) + quantity,
          expiresAt: expiresAt.toISOString(),
          updatedAt: now.toISOString(),
        };
        try {
          await this.saveReservationRecord(updated, ttlMinutes);
        } catch (error) {
          await this.repo
            .releaseStockReservation({
              tenantId: data.tenantId,
              productId: data.productId,
              warehouseId: data.warehouseId,
              quantity,
            })
            .catch(() => undefined);
          throw error;
        }
        return updated;
      }
    }

    await this.repo.reserveStock({
      tenantId: data.tenantId,
      productId: data.productId,
      warehouseId: data.warehouseId,
      quantity,
    });

    const record: PosStockReservationRecord = {
      id: randomUUID(),
      tenantId: data.tenantId,
      productId: data.productId,
      warehouseId: data.warehouseId,
      posSessionId: data.posSessionId ?? null,
      quantity,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    try {
      await this.saveReservationRecord(record, ttlMinutes);
    } catch (error) {
      // Compensate DB reservation if the ephemeral reservation record cannot be stored.
      await this.repo
        .releaseStockReservation({
          tenantId: data.tenantId,
          productId: data.productId,
          warehouseId: data.warehouseId,
          quantity,
        })
        .catch(() => undefined);
      throw error;
    }

    return record;
  }

  async releaseReservation(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    reservationId: string;
  }): Promise<void> {
    await this.ensureResources(data.tenantId, data.productId, data.warehouseId);
    const record = await this.getReservationRecord(data.reservationId);
    if (!record) return; // idempotent: expired/already released
    if (
      record.tenantId !== data.tenantId ||
      record.productId !== data.productId ||
      record.warehouseId !== data.warehouseId
    ) {
      throw new BadRequestException('Reservation does not match stock target');
    }

    const deleted = await this.deleteReservationRecord(record);
    if (!deleted) return;

    await this.repo.releaseStockReservation({
      tenantId: data.tenantId,
      productId: data.productId,
      warehouseId: data.warehouseId,
      quantity: record.quantity,
    });
  }

  async releaseReservationsBySession(
    tenantId: string,
    posSessionId: string,
  ): Promise<{ released: number }> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    if (!posSessionId?.trim()) throw new BadRequestException('POS session ID is required');
    const ids = await this.getSessionReservationIds(tenantId, posSessionId);
    let released = 0;
    for (const id of ids) {
      const record = await this.getReservationRecord(id);
      if (!record) {
        await this.removeSessionReservationId(tenantId, posSessionId, id).catch(() => undefined);
        continue;
      }
      const deleted = await this.deleteReservationRecord(record);
      if (!deleted) continue;
      await this.repo
        .releaseStockReservation({
          tenantId: record.tenantId,
          productId: record.productId,
          warehouseId: record.warehouseId,
          quantity: record.quantity,
        })
        .catch(() => undefined);
      released += 1;
    }
    // Cleanup session index key
    await this.redis?.del(this.sessionKey(tenantId, posSessionId)).catch(() => undefined);
    this.memorySessionIndex.delete(this.sessionKey(tenantId, posSessionId));
    return { released };
  }

  private parsePositiveQuantity(quantity: number): number {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new BadRequestException('Quantity must be positive and finite');
    }
    return quantity;
  }

  private normalizeTtlMinutes(ttlMinutes?: number): number {
    if (ttlMinutes === undefined || ttlMinutes === null) return DEFAULT_RESERVATION_TTL_MINUTES;
    if (!Number.isFinite(ttlMinutes) || ttlMinutes <= 0) {
      throw new BadRequestException('TTL must be a positive number of minutes');
    }
    return Math.min(1440, Math.floor(ttlMinutes));
  }

  private reservationKey(id: string): string {
    return `${POS_RESERVATION_PREFIX}${id}`;
  }

  private sessionKey(tenantId: string, posSessionId: string): string {
    return `${POS_RESERVATION_SESSION_PREFIX}${tenantId}:${posSessionId}`;
  }

  // In-memory fallback when Redis is unavailable (single-instance safety net).
  private readonly memoryReservations = new Map<string, PosStockReservationRecord>();
  private readonly memorySessionIndex = new Map<string, Set<string>>();

  private async saveReservationRecord(
    record: PosStockReservationRecord,
    ttlMinutes: number,
  ): Promise<void> {
    const ttlSeconds = Math.max(60, ttlMinutes * 60);
    if (this.redis) {
      await this.redis.set(
        this.reservationKey(record.id),
        JSON.stringify(record),
        'EX',
        ttlSeconds,
      );
      if (record.posSessionId) {
        const sk = this.sessionKey(record.tenantId, record.posSessionId);
        await this.redis.sadd(sk, record.id);
        await this.redis.expire(sk, ttlSeconds);
      }
      return;
    }
    this.memoryReservations.set(record.id, record);
    if (record.posSessionId) {
      const sk = this.sessionKey(record.tenantId, record.posSessionId);
      const set = this.memorySessionIndex.get(sk) ?? new Set<string>();
      set.add(record.id);
      this.memorySessionIndex.set(sk, set);
    }
  }

  private async getReservationRecord(id: string): Promise<PosStockReservationRecord | null> {
    if (this.redis) {
      const raw = await this.redis.get(this.reservationKey(id));
      if (!raw) return null;
      try {
        return JSON.parse(raw) as PosStockReservationRecord;
      } catch {
        return null;
      }
    }
    const record = this.memoryReservations.get(id);
    if (!record) return null;
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      this.memoryReservations.delete(id);
      return null;
    }
    return record;
  }

  private async deleteReservationRecord(record: PosStockReservationRecord): Promise<boolean> {
    if (this.redis) {
      const deleted = await this.redis.del(this.reservationKey(record.id));
      if (record.posSessionId) {
        await this.redis
          .srem(this.sessionKey(record.tenantId, record.posSessionId), record.id)
          .catch(() => undefined);
      }
      return deleted > 0;
    }
    const existed = this.memoryReservations.delete(record.id);
    if (record.posSessionId) {
      this.memorySessionIndex
        .get(this.sessionKey(record.tenantId, record.posSessionId))
        ?.delete(record.id);
    }
    return existed;
  }

  private async getSessionReservationIds(
    tenantId: string,
    posSessionId: string,
  ): Promise<string[]> {
    const sk = this.sessionKey(tenantId, posSessionId);
    if (this.redis) {
      return await this.redis.smembers(sk);
    }
    return Array.from(this.memorySessionIndex.get(sk) ?? []);
  }

  private async removeSessionReservationId(
    tenantId: string,
    posSessionId: string,
    id: string,
  ): Promise<void> {
    const sk = this.sessionKey(tenantId, posSessionId);
    if (this.redis) {
      await this.redis.srem(sk, id);
      return;
    }
    this.memorySessionIndex.get(sk)?.delete(id);
  }

  private async findSessionProductReservation(
    tenantId: string,
    posSessionId: string,
    productId: string,
    warehouseId: string,
  ): Promise<PosStockReservationRecord | null> {
    const ids = await this.getSessionReservationIds(tenantId, posSessionId);
    for (const id of ids) {
      const record = await this.getReservationRecord(id);
      if (!record) continue;
      if (
        record.tenantId === tenantId &&
        record.posSessionId === posSessionId &&
        record.productId === productId &&
        record.warehouseId === warehouseId
      ) {
        return record;
      }
    }
    return null;
  }

  private async ensureResources(tenantId: string, productId: string, warehouseId: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const [product, warehouse] = await Promise.all([
      this.repo.findProductById(productId, tenantId),
      this.repo.findWarehouseById(warehouseId),
    ]);
    if (!product || product.tenantId !== tenantId) throw new NotFoundException('Product not found');
    if (!warehouse || warehouse.tenantId !== tenantId)
      throw new NotFoundException('Warehouse not found');
  }
}
