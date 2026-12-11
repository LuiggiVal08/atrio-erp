import { Optional } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CurrencyRateService } from '@/modules/localization/application/currency-rate.service';

import { DocumentStateMachine } from '../domain/document-state-machine';
import { DocumentStatus } from '../domain/document.entity';
import { DocumentRepository } from '../domain/document.repository.interface';
import { DocumentEventEmitter } from '../infrastructure/document-event-emitter';

export interface ApproveDocumentContext {
  tenantId: string;
  userId: string;
}

export class ApproveDocumentUseCase {
  constructor(
    private readonly documentRepository: DocumentRepository,
    private readonly stateMachine: DocumentStateMachine,
    private readonly eventEmitter: DocumentEventEmitter,
    private readonly prisma: PrismaService,
    @Optional() private readonly rates?: CurrencyRateService,
  ) {}

  async execute(documentId: string, ctx: ApproveDocumentContext) {
    const doc = await this.documentRepository.findById(documentId, ctx.tenantId);
    if (!doc) {
      throw new Error('Document not found');
    }

    this.stateMachine.transition(doc.status, DocumentStatus.APPROVED);

    const previousStatus = doc.status;
    const now = new Date();

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: { baseCurrency: true },
    });

    let exchangeRate: number | null = null;
    const baseCurrency = normalizeCurrency(tenant?.baseCurrency);
    if (tenant && normalizeCurrency(doc.currency) !== baseCurrency) {
      const existingRate = Number(doc.exchangeRate);
      if (Number.isFinite(existingRate) && existingRate > 0) {
        exchangeRate = existingRate;
      } else if (this.rates) {
        const registered = await this.rates.getRateAtDate(
          ctx.tenantId,
          normalizeCurrency(doc.currency),
          baseCurrency,
          now,
        );
        exchangeRate = registered.rate;
      }
    }

    const payload = {
      approvedBy: ctx.userId,
      approvedAt: now.toISOString(),
      grandTotal: doc.grandTotal,
      currency: doc.currency,
      exchangeRate,
    };

    const [updated] = await this.prisma.$transaction([
      this.prisma.document.update({
        where: { id: documentId, tenantId: ctx.tenantId, status: previousStatus },
        data: {
          status: DocumentStatus.APPROVED,
          approvedById: ctx.userId,
          approvedAt: now,
          ...(exchangeRate !== null ? { exchangeRate } : {}),
        },
        include: { lines: true },
      }),
      this.prisma.documentEvent.create({
        data: {
          tenantId: ctx.tenantId,
          documentId,
          eventType: 'document.approved',
          previousStatus,
          newStatus: DocumentStatus.APPROVED,
          payload,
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

    this.eventEmitter.emit('document.approved', {
      eventType: 'document.approved',
      tenantId: ctx.tenantId,
      documentId,
      documentType: doc.documentType,
      timestamp: now.toISOString(),
      triggeredBy: ctx.userId,
      metadata: {
        ...payload,
        lines,
      },
    });

    return this.mapToEntity(updated);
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
