import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';

import { InventoryRepository } from '../domain/inventory.repository.interface';

@Injectable()
export class TransferService {
  constructor(
    @Inject('InventoryRepository') private readonly repo: InventoryRepository,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async create(data: {
    tenantId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    productId: string;
    quantity: number;
    notes?: string;
    lotNumber?: string;
    exchangeRateSnapshot?: number;
    operationId?: string;
  }) {
    const { operationId, ...payload } = data;
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'inventory.transfer.create',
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
        const found = await this.repo.findTransferById(resultRef);
        if (found?.tenantId === data.tenantId) return found;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    if (data.fromWarehouseId === data.toWarehouseId) {
      throw new BadRequestException('Source and destination warehouses must be different');
    }
    if (!Number.isFinite(data.quantity) || data.quantity <= 0)
      throw new BadRequestException('Quantity must be positive');

    const [product, source, destination, sourcePoint, balances] = await Promise.all([
      this.repo.findProductById(data.productId, data.tenantId),
      this.repo.findWarehouseById(data.fromWarehouseId),
      this.repo.findWarehouseById(data.toWarehouseId),
      this.repo.findReorderPoint(data.productId, data.fromWarehouseId),
      this.repo.findStockBalances(data.tenantId),
    ]);
    if (
      !product ||
      !product.isActive ||
      product.isService ||
      !source ||
      !destination ||
      source.tenantId !== data.tenantId ||
      destination.tenantId !== data.tenantId ||
      !source.isActive ||
      !destination.isActive
    ) {
      throw new NotFoundException('Active transfer resources not found');
    }
    const stock = await this.repo.getStock(data.productId, data.fromWarehouseId, data.tenantId);
    const available = stock
      ? (stock.availableQuantity ?? stock.quantity - (stock.committedQuantity ?? 0))
      : 0;
    if (!stock || available < data.quantity) {
      throw new BadRequestException('Insufficient stock in source warehouse');
    }

    const productPolicy = balances.find((balance) => balance.productId === data.productId)?.product;
    const sourceFloor =
      sourcePoint && sourcePoint.isActive !== false
        ? sourcePoint.minQuantity
        : Math.max(Number(productPolicy?.reorderPoint ?? 0), Number(productPolicy?.minStock ?? 0));
    if (available - data.quantity < sourceFloor) {
      throw new BadRequestException(
        'Transfer would leave source warehouse below its reorder point',
      );
    }

    const created = await this.repo.createTransfer(
      payload as Parameters<InventoryRepository['createTransfer']>[0],
    );
    if (claim) await this.idempotency!.complete(claim, created.id);
    return created;
  }

  async findAll(tenantId: string) {
    return this.repo.findTransfersByTenant(tenantId);
  }

  async findById(tenantId: string, id: string) {
    const transfer = await this.repo.findTransferById(id);
    if (!transfer || transfer.tenantId !== tenantId)
      throw new NotFoundException('Transfer not found');
    return transfer;
  }

  async dispatch(tenantId: string, id: string, userId?: string) {
    const transfer = await this.findById(tenantId, id);
    if (transfer.status !== 'pending')
      throw new BadRequestException('Only pending transfers can be dispatched');
    return this.repo.dispatchTransfer(id, tenantId, userId);
  }

  async receive(
    tenantId: string,
    id: string,
    data: { quantity: number; closeShortage?: boolean; userId?: string },
  ) {
    const transfer = await this.findById(tenantId, id);
    if (transfer.status !== 'in_transit')
      throw new BadRequestException('Only in-transit transfers can be received');
    if (!Number.isFinite(data.quantity) || data.quantity < 0)
      throw new BadRequestException('Received quantity must be zero or positive');
    if (!data.closeShortage && data.quantity <= 0)
      throw new BadRequestException('Received quantity must be positive');
    if (data.quantity > transfer.pendingQuantity) {
      throw new BadRequestException('Received quantity exceeds the pending transfer quantity');
    }
    return this.repo.receiveTransfer(id, tenantId, data);
  }

  async cancel(tenantId: string, id: string) {
    const transfer = await this.findById(tenantId, id);
    if (transfer.status !== 'pending')
      throw new BadRequestException('Only pending transfers can be cancelled');
    return this.repo.cancelTransfer(id, tenantId);
  }
}
