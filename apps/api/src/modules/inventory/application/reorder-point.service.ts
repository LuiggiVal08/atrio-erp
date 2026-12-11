import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';

import { InventoryRepository } from '../domain/inventory.repository.interface';

export interface ReplenishmentTransfer {
  fromWarehouseId: string;
  fromWarehouseName: string;
  availableQuantity: number;
  protectedQuantity: number;
  transferableQuantity: number;
  quantity: number;
}

export interface ReplenishmentAdvice {
  productId: string;
  warehouseId: string;
  need: number;
  action: 'none' | 'transfer' | 'transfer+buy' | 'buy';
  transfers: ReplenishmentTransfer[];
  buyQuantity: number;
}

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

@Injectable()
export class ReorderPointService {
  constructor(@Inject('InventoryRepository') private readonly repo: InventoryRepository) {}

  async set(data: {
    tenantId: string;
    productId: string;
    warehouseId: string;
    minQuantity: number;
    maxQuantity: number;
  }) {
    this.validateRange(data.minQuantity, data.maxQuantity);
    const [product, warehouse] = await Promise.all([
      this.repo.findProductById(data.productId, data.tenantId),
      this.repo.findWarehouseById(data.warehouseId),
    ]);
    if (
      !product ||
      product.tenantId !== data.tenantId ||
      !product.isActive ||
      product.isService ||
      !warehouse ||
      warehouse.tenantId !== data.tenantId ||
      !warehouse.isActive
    ) {
      throw new NotFoundException('Active stock resources not found');
    }
    return this.repo.setReorderPoint(data);
  }

  private validateRange(min: number, max: number) {
    if (!Number.isFinite(min) || min < 0)
      throw new BadRequestException('Minimum quantity must be >= 0');
    if (!Number.isFinite(max) || max <= min)
      throw new BadRequestException('Maximum quantity must be greater than minimum');
  }

  async findAll(tenantId: string) {
    return this.repo.findReorderPointsByTenant(tenantId);
  }

  async findOne(tenantId: string, productId: string, warehouseId: string) {
    const point = await this.repo.findReorderPoint(productId, warehouseId);
    if (!point || point.tenantId !== tenantId)
      throw new NotFoundException('Reorder point not found');
    return point;
  }

  async update(
    tenantId: string,
    id: string,
    data: { minQuantity?: number; maxQuantity?: number; isActive?: boolean },
  ) {
    const point = await this.repo.findReorderPointById(id, tenantId);
    if (!point || point.tenantId !== tenantId)
      throw new NotFoundException('Reorder point not found');
    this.validateRange(
      data.minQuantity ?? point.minQuantity,
      data.maxQuantity ?? point.maxQuantity,
    );
    return this.repo.updateReorderPoint(id, data, tenantId);
  }

  async delete(tenantId: string, id: string) {
    const point = await this.repo.findReorderPointById(id, tenantId);
    if (!point || point.tenantId !== tenantId)
      throw new NotFoundException('Reorder point not found');
    return this.repo.deleteReorderPoint(id, tenantId);
  }

  async findLowStock(tenantId: string) {
    return this.repo.findLowStock(tenantId);
  }

  async getReplenishmentAdvice(tenantId: string): Promise<ReplenishmentAdvice[]> {
    const [alerts, balances, reorderPoints] = await Promise.all([
      this.repo.findLowStock(tenantId),
      this.repo.findStockBalances(tenantId),
      this.repo.findReorderPointsByTenant(tenantId),
    ]);

    const reorderByKey = new Map(
      reorderPoints
        .filter((point) => point.isActive !== false)
        .map((point) => [`${point.productId}:${point.warehouseId}`, point.minQuantity]),
    );
    const balancesByProduct = new Map<string, any[]>();
    for (const balance of balances) {
      const list = balancesByProduct.get(balance.productId) ?? [];
      list.push(balance);
      balancesByProduct.set(balance.productId, list);
    }

    return alerts.map((alert) => {
      const need = roundQuantity(
        Math.max(0, (alert.maxQuantity ?? alert.minQuantity) - alert.currentQuantity),
      );
      const candidates = (balancesByProduct.get(alert.productId) ?? [])
        .filter((balance) => balance.warehouseId !== alert.warehouseId)
        .map((balance) => {
          const available = Math.max(
            0,
            Number(balance.quantity ?? 0) - Number(balance.committedQuantity ?? 0),
          );
          const protectedQuantity =
            reorderByKey.get(`${alert.productId}:${balance.warehouseId}`) ??
            Math.max(
              Number(balance.product?.reorderPoint ?? 0),
              Number(balance.product?.minStock ?? 0),
            );
          return {
            fromWarehouseId: String(balance.warehouseId),
            fromWarehouseName: String(balance.warehouse?.name ?? balance.warehouseId),
            availableQuantity: roundQuantity(available),
            protectedQuantity: roundQuantity(protectedQuantity),
            transferableQuantity: roundQuantity(Math.max(0, available - protectedQuantity)),
          };
        })
        .filter((candidate) => candidate.transferableQuantity > 0)
        .sort((a, b) => b.transferableQuantity - a.transferableQuantity);

      let remaining = need;
      const transfers: ReplenishmentTransfer[] = [];
      for (const candidate of candidates) {
        if (remaining <= 0) break;
        const quantity = roundQuantity(Math.min(remaining, candidate.transferableQuantity));
        transfers.push({ ...candidate, quantity });
        remaining = roundQuantity(remaining - quantity);
      }

      const buyQuantity = Math.max(0, remaining);
      const action: ReplenishmentAdvice['action'] =
        need <= 0
          ? 'none'
          : buyQuantity <= 0
            ? 'transfer'
            : transfers.length > 0
              ? 'transfer+buy'
              : 'buy';

      return {
        productId: alert.productId,
        warehouseId: alert.warehouseId,
        need,
        action,
        transfers,
        buyQuantity,
      };
    });
  }
}
