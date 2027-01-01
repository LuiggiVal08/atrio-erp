import { ConflictException } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { DocumentEventRepository } from '../domain/document-event.repository.interface';
import { DocumentStateMachine } from '../domain/document-state-machine';
import { DocumentStatus } from '../domain/document.entity';
import { DocumentRepository } from '../domain/document.repository.interface';
import { DocumentEventEmitter } from '../infrastructure/document-event-emitter';

export interface TransitionDocumentContext {
  tenantId: string;
  userId: string;
  operationId?: string;
}

export class TransitionDocumentUseCase {
  constructor(
    private readonly documentRepository: DocumentRepository,
    private readonly stateMachine: DocumentStateMachine,
    private readonly eventRepository: DocumentEventRepository,
    private readonly eventEmitter: DocumentEventEmitter,
    private readonly prisma: PrismaService,
    private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async execute(
    documentId: string,
    targetStatus: DocumentStatus,
    ctx: TransitionDocumentContext,
    extra?: { rejectionReason?: string },
  ) {
    const claim =
      ctx.operationId && this.idempotency
        ? {
            tenantId: ctx.tenantId,
            operationType: 'document.transition',
            operationId: ctx.operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              documentId,
              targetStatus,
              tenantId: ctx.tenantId,
              userId: ctx.userId,
              rejectionReason: extra?.rejectionReason ?? null,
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
      const doc = await this.documentRepository.findById(documentId, ctx.tenantId);
      if (!doc) {
        throw new Error('Document not found');
      }

      this.stateMachine.transition(doc.status, targetStatus);

      const previousStatus = doc.status;
      const action = this.stateMachine.getAction(previousStatus, targetStatus);

      const [updated] = await this.prisma.$transaction([
        this.prisma.document.update({
          where: { id: documentId, tenantId: ctx.tenantId },
          data: {
            status: targetStatus,
            ...(extra?.rejectionReason ? { rejectionReason: extra.rejectionReason } : {}),
          },
          include: { lines: true },
        }),
        this.prisma.documentEvent.create({
          data: {
            tenantId: ctx.tenantId,
            documentId,
            eventType: `document.${action || 'status-changed'}`,
            previousStatus,
            newStatus: targetStatus,
            payload: { action, rejectionReason: extra?.rejectionReason },
            createdById: ctx.userId,
          },
        }),
      ]);

      const lines = updated.lines.map((l: any) => ({
        productId: l.productId,
        warehouseId: l.warehouseId,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
        description: l.description,
      }));

      this.eventEmitter.emit(`document.${action || 'status-changed'}`, {
        eventType: `document.${action || 'status-changed'}`,
        tenantId: ctx.tenantId,
        documentId,
        documentType: doc.documentType,
        timestamp: new Date().toISOString(),
        triggeredBy: ctx.userId,
        metadata: {
          previousStatus,
          newStatus: targetStatus,
          action,
          rejectionReason: extra?.rejectionReason,
          lines,
        },
      });

      const result = this.mapToEntity(updated);
      if (claim) {
        await this.idempotency!.complete(claim, JSON.stringify(result));
      }
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  private mapToEntity(doc: any) {
    return {
      ...doc,
      exchangeRate: doc.exchangeRate ? Number(doc.exchangeRate) : null,
      subtotal: Number(doc.subtotal),
      taxTotal: Number(doc.taxTotal),
      discountTotal: Number(doc.discountTotal),
      grandTotal: Number(doc.grandTotal),
    };
  }
}
