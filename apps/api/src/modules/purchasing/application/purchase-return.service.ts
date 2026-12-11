import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import {
  IPurchasingRepository,
  PURCHASING_REPOSITORY,
} from '../domain/purchasing.repository.interface';

@Injectable()
export class PurchaseReturnService {
  constructor(
    @Inject(PURCHASING_REPOSITORY) private readonly repo: IPurchasingRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async findAll(tenantId: string) {
    return this.repo.findReturnsByTenant(tenantId);
  }

  async findById(id: string, tenantId?: string) {
    const ret = await this.repo.findReturnById(id);
    if (!ret || (tenantId && ret.tenantId !== tenantId))
      throw new NotFoundException('Purchase return not found');
    return ret;
  }

  async updateStatus(id: string, status: string, tenantId?: string, userId?: string) {
    const ret = await this.findById(id, tenantId);
    if (ret.status === status) return ret;
    // approved is the existing UI's Procesar action; completion is bookkeeping only.
    const transitions: Record<string, string[]> = {
      draft: ['approved', 'rejected', 'cancelled'],
      pending: ['approved', 'rejected', 'cancelled'],
      approved: ['completed'],
    };
    if (!transitions[ret.status]?.includes(status))
      throw new BadRequestException('Invalid purchase return transition');
    const lines = ret.lines as Array<{
      purchaseOrderLineId: string;
      productId: string;
      warehouseId: string;
      quantity: number;
      conversionFactor?: number;
    }>;
    const updated = await this.repo.transitionReturnStatus(id, ret.tenantId, ret.status, status);
    if (!updated) throw new ConflictException('Purchase return status changed');
    if (status === 'approved') {
      this.eventEmitter.emit('document.returned', {
        eventType: 'document.returned',
        tenantId: ret.tenantId,
        documentId: ret.id,
        documentType: 'purchase_return',
        timestamp: new Date().toISOString(),
        triggeredBy: userId ?? ret.userId ?? null,
        metadata: {
          operationId: ret.id,
          purchaseOrderId: ret.purchaseOrderId,
          lines: lines.map((line) => ({
            ...line,
            lineId: line.purchaseOrderLineId,
            baseQuantity: line.quantity * (line.conversionFactor ?? 1),
          })),
          reasonCode: ret.reasonCode,
          resolution: ret.resolution,
          supplierCreditNo: ret.supplierCreditNo,
        },
      });
    }
    if (
      ['completed', 'rejected', 'cancelled'].includes(status) &&
      !(await this.repo.hasOpenInvoicesForOrder(ret.tenantId, ret.purchaseOrderId))
    ) {
      await this.repo.markOrderClosed(ret.purchaseOrderId, ret.tenantId);
    }
    return updated;
  }

  async delete(id: string, tenantId?: string) {
    const ret = await this.findById(id, tenantId);
    if (!['draft', 'pending'].includes(ret.status))
      throw new BadRequestException('Cannot delete processed purchase returns');
    await this.repo.deleteReturn(id);
  }
}
