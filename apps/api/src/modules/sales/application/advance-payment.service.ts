import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';

@Injectable()
export class AdvancePaymentService {
  constructor(private readonly prisma: PrismaService) {}

  async createAdvance(input: {
    tenantId: string;
    salesOrderId: string;
    amount: number;
    currency: string;
    paymentMethodId?: string;
    exchangeRateApplied?: number;
    paidAt?: Date;
    operationId?: string;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new BadRequestException('Advance amount must be positive');
    }
    return this.prisma.advancePayment.create({
      data: {
        tenantId: input.tenantId,
        salesOrderId: input.salesOrderId,
        paymentMethodId: input.paymentMethodId ?? null,
        currency: input.currency.toUpperCase(),
        amount: input.amount,
        exchangeRateApplied: input.exchangeRateApplied ?? null,
        paidAt: input.paidAt ?? new Date(),
        operationId: input.operationId ?? null,
      },
    });
  }

  async applyToDocument(tenantId: string, advanceId: string, documentId: string) {
    const advance = await this.prisma.advancePayment.findFirst({
      where: { id: advanceId, tenantId },
    });
    if (!advance) throw new NotFoundException('Advance payment not found');
    if (advance.status !== 'PENDING') throw new BadRequestException('Advance payment is not pending');
    return this.prisma.advancePayment.update({
      where: { id: advanceId },
      data: { status: 'APPLIED', appliedToDocumentId: documentId },
    });
  }

  async openReceivable(input: {
    tenantId: string;
    customerId: string;
    documentId: string;
    amount: number;
    currency: string;
    salesOrderId?: string;
    dueDate?: Date;
  }) {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new BadRequestException('Receivable amount must be positive');
    }
    return this.prisma.receivable.upsert({
      where: { tenantId_documentId: { tenantId: input.tenantId, documentId: input.documentId } },
      create: {
        tenantId: input.tenantId,
        customerId: input.customerId,
        documentId: input.documentId,
        salesOrderId: input.salesOrderId ?? null,
        originalAmount: input.amount,
        balance: input.amount,
        currency: input.currency.toUpperCase(),
        dueDate: input.dueDate ?? null,
        status: 'OPEN',
      },
      update: {},
    });
  }
}
