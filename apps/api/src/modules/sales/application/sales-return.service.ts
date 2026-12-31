import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CreateCounterDocumentUseCase } from '@/modules/document-engine/application/create-counter-document.use-case';
import { InventoryRepository } from '@/modules/inventory/domain/inventory.repository.interface';

import { SalesReturnRepository } from '../domain/sales-return.repository.interface';
import { CommissionService } from './commission.service';

@Injectable()
export class SalesReturnService {
  constructor(
    @Inject('SalesReturnRepository') private readonly repo: SalesReturnRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly commissionService: CommissionService,
    private readonly prisma: PrismaService,
    @Inject(CreateCounterDocumentUseCase)
    private readonly createCounterDocumentUseCase: CreateCounterDocumentUseCase,
    private readonly operationIdempotencyService: OperationIdempotencyService,
    @Inject('InventoryRepository') private readonly inventoryRepo: InventoryRepository,
  ) {}

  async create(data: any) {
    if (data.total < 0) throw new BadRequestException('Total must be >= 0');
    if (!data.reasonCode) data.reasonCode = 'other';
    if (!data.productCondition) data.productCondition = 'saleable';
    if (!data.destination)
      data.destination = data.productCondition === 'saleable' ? 'sellable_stock' : 'quarantine';
    if (!data.resolution) data.resolution = 'credit_note';
    data.lines = data.lines ?? [];
    return this.repo.create(data);
  }

  async findAll(tenantId: string) {
    return this.repo.findByTenant(tenantId);
  }

  async findById(id: string, tenantId: string) {
    const ret = await this.repo.findById(id, tenantId);
    if (!ret) throw new NotFoundException('Sales return not found');
    return ret;
  }

  async updateStatus(id: string, status: string, tenantId: string) {
    const ret = await this.repo.findById(id, tenantId);
    if (!ret) throw new NotFoundException('Sales return not found');
    if (!['draft', 'approved', 'rejected', 'completed', 'cancelled'].includes(status)) {
      throw new BadRequestException('Invalid sales return status');
    }

    // Guard: reject soft-deleted returns (deletedAt is set by Prisma, may appear on mock)
    const returnAny: any = ret;
    if (returnAny.deletedAt) {
      throw new BadRequestException('Cannot process a soft-deleted return');
    }

    // Idempotency check for approved status
    if (status === 'approved') {
      const lines = (ret.lines ?? []) as Array<{
        productId: string;
        warehouseId: string;
        quantity: number;
        productCondition?: string;
        lineId?: string;
      }>;
      const payloadHash = OperationIdempotencyService.hashPayload({
        id: ret.id,
        invoiceId: ret.invoiceId,
        total: ret.total,
        lines,
      });
      const idempotencyClaim = await this.operationIdempotencyService.claim({
        tenantId: ret.tenantId,
        operationType: 'sales-return',
        operationId: `sales-return-${id}`,
        payloadHash,
      });

      if (idempotencyClaim.replay) {
        // Replay: return cached result without duplicating effects
        if (!idempotencyClaim.resultRef) {
          throw new ConflictException('Sales return approval is already in progress');
        }
        const parsed = OperationIdempotencyService.parseResult<{
          creditNoteId: string;
          status: string;
        }>(idempotencyClaim.resultRef);
        return {
          id: ret.id,
          creditNoteId: parsed?.creditNoteId,
          status: parsed?.status,
        };
      }

      // Not a replay: proceed with approved handling
      if (ret.status === 'approved') {
        return {
          id: ret.id,
          creditNoteId: ret.creditNoteId,
          status: ret.status,
        };
      }

      return this.handleApprovedReturn(ret, tenantId, {
        tenantId: ret.tenantId,
        operationType: 'sales-return',
        operationId: `sales-return-${id}`,
        payloadHash,
      });
    }

    // Para otros estados (draft, rejected, cancelled), solo persistir el estado
    const updated = await this.repo.updateStatus(id, status, tenantId);
    return updated;
  }

  private async handleApprovedReturn(
    ret: any,
    tenantId: string,
    claimInput?: {
      tenantId: string;
      operationType: string;
      operationId: string;
      payloadHash: string;
    },
  ) {
    const id = ret.id;
    const invoiceId = ret.invoiceId;
    const total = ret.total;
    const lines = (ret.lines ?? []) as Array<{
      productId: string;
      warehouseId: string;
      quantity: number;
      productCondition?: string;
      lineId?: string;
    }>;

    // Build payloadHash if claimInput not provided (for internal use)
    if (!claimInput) {
      const payloadHash = OperationIdempotencyService.hashPayload({
        id,
        invoiceId,
        total,
        lines,
      });
      claimInput = {
        tenantId: ret.tenantId,
        operationType: 'sales-return',
        operationId: `sales-return-${id}`,
        payloadHash,
      };
    }

    // 2. Start single transaction with Serializable isolation
    // The mock $transaction passes an object with methods to the fn
    try {
      const result: any = await this.prisma.$transaction(async (tx) => {
        // Create credit note using executeInTransaction within transaction
        const ctx: any = {
          tenantId: ret.tenantId,
          userId: ret.userId,
        };

        // Build lines for counter document from return lines
        const counterLines = (ret.lines ?? []).map((line: any, _idx: number) => ({
          description: line.description || 'Returned item',
          quantity: line.quantity,
          unitPrice: line.unitPrice ?? total / Math.max(1, ret.lines?.length || 1),
          taxRate: line.taxRate ?? 10,
          productId: line.productId,
        }));

        const dto: any = {
          counterDocumentType: 'credit_note',
          lines: counterLines,
        };

        // Use executeInTransaction instead of execute to keep NC creation inside tx
        const creditNote = await this.createCounterDocumentUseCase.executeInTransaction(
          invoiceId,
          dto,
          ctx,
          tx,
        );

        // 4. Adjust commissions for the return
        await this.commissionService.adjustForReturn(invoiceId, total, tx);

        // 5. Adjust stock for each line using adjustStockInTransaction (single route, never stockService.adjust inside tx)
        // sellable → ADJUSTMENT_IN, quarantine/damaged → no stock adjustment (shrinkage registered via return flow only)
        const stockPromises = lines.map(async (line: any, idx: number) => {
          // Determine if line product is saleable
          const lineProductCondition = line.productCondition ?? ret.productCondition;
          if (lineProductCondition !== 'saleable') {
            // Non-saleable items (quarantine, damaged, etc.): no stock adjustment via adjustStockInTransaction.
            // Shrinkage is registered by the return flow; the legacy handler also did not move stock in this case.
            // Still emit item status / line tracking below if needed, but skip stock movement.
            return;
          }

          const type = 'in';
          const operationId = `sales-return-${id}-${line.lineId ?? String(idx)}`;

          return this.inventoryRepo.adjustStockInTransaction(tx, {
            tenantId: ret.tenantId,
            productId: line.productId,
            warehouseId: line.warehouseId,
            type,
            quantity: line.quantity,
            operationId,
            referenceType: 'sales_return',
            referenceId: id,
            movementReason: 'Devolución de cliente',
          });
        });

        await Promise.all(stockPromises);

        // 6. Update return status to approved with creditNoteId
        const updatedReturn = await tx.salesReturn.update({
          where: { id },
          data: {
            status: 'approved',
            creditNoteId: creditNote.id,
          },
        });

        return { creditNote, updatedReturn };
      });

      // 7. Mark idempotency as complete with result AFTER tx commit
      const { creditNote, updatedReturn } = result;
      const completeResult = {
        creditNoteId: creditNote.id,
        status: 'approved',
      };
      await this.operationIdempotencyService.complete(claimInput, JSON.stringify(completeResult));

      // 8. Emit document.returned SOLO después del commit y complete
      const eventPayload = {
        eventType: 'document.returned',
        tenantId: ret.tenantId,
        documentId: id,
        documentType: 'sales_return',
        timestamp: new Date().toISOString(),
        triggeredBy: ret.userId ?? null,
        metadata: {
          operationId: id,
          invoiceId: invoiceId,
          lines: lines.map((line, idx) => ({
            ...line,
            lineId: line.lineId ?? String(idx),
          })),
          productCondition: ret.productCondition,
          resolution: ret.resolution,
          cashRegisterId: ret.cashRegisterId,
          amount: total,
          creditNoteId: creditNote.id,
          inventoryApplied: true,
        },
      };

      this.eventEmitter.emit('document.returned', eventPayload);

      return {
        id: updatedReturn.id,
        creditNoteId: creditNote.id,
        status: updatedReturn.status,
      };
    } catch (error) {
      // ON ERROR: release the claim and re-throw the original error
      await this.operationIdempotencyService.release(claimInput);
      throw error;
    }
  }

  async delete(id: string, tenantId: string): Promise<void> {
    const ret = await this.repo.findById(id, tenantId);
    if (!ret) throw new NotFoundException('Sales return not found');
    await this.repo.delete(id, tenantId);
  }
}
