import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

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
    const currency = input.currency.toUpperCase();
    const order = await this.prisma.salesOrder.findFirst({
      where: { id: input.salesOrderId, tenantId: input.tenantId },
      select: { id: true, total: true, currency: true },
    });
    if (!order) throw new NotFoundException('Sales order not found');
    if (order.currency.toUpperCase() !== currency) {
      throw new BadRequestException('Advance currency must match the sales order currency');
    }
    const pending = await this.prisma.advancePayment.findMany({
      where: { tenantId: input.tenantId, salesOrderId: input.salesOrderId, status: 'PENDING' },
      select: { amount: true },
    });
    const alreadyAdvanced = pending.reduce((sum, advance) => sum + Number(advance.amount), 0);
    if (round2(alreadyAdvanced + input.amount) > round2(Number(order.total))) {
      throw new BadRequestException('Advance cannot exceed the pending sales order balance');
    }
    const created = await this.prisma.advancePayment.create({
      data: {
        tenantId: input.tenantId,
        salesOrderId: input.salesOrderId,
        paymentMethodId: input.paymentMethodId ?? null,
        currency,
        amount: input.amount,
        exchangeRateApplied: input.exchangeRateApplied ?? null,
        paidAt: input.paidAt ?? new Date(),
        operationId: input.operationId ?? null,
      },
    });
    await this.prisma.salesOrder.update({
      where: { id: order.id },
      data: { advanceAppliedTotal: { increment: round2(input.amount) } },
    });
    return created;
  }

  async applyAdvanceDiscount(input: {
    tenantId: string;
    salesOrderId: string;
    documentId: string;
    total: number;
    currency: string;
  }) {
    const currency = input.currency.toUpperCase();
    const advances = await this.prisma.advancePayment.findMany({
      where: {
        tenantId: input.tenantId,
        salesOrderId: input.salesOrderId,
        status: 'PENDING',
      },
      select: { id: true, amount: true, currency: true },
    });
    const eligible = advances.filter((advance) => advance.currency.toUpperCase() === currency);
    const discount = round2(eligible.reduce((sum, advance) => sum + Number(advance.amount), 0));
    if (discount > round2(input.total)) {
      throw new BadRequestException('Advances cannot exceed the invoice total');
    }
    if (eligible.length) {
      await this.prisma.advancePayment.updateMany({
        where: {
          id: { in: eligible.map((advance) => advance.id) },
          tenantId: input.tenantId,
          status: 'PENDING',
        },
        data: { status: 'APPLIED', appliedToDocumentId: input.documentId },
      });
    }
    return discount;
  }

  async applyToDocument(tenantId: string, advanceId: string, documentId: string) {
    const advance = await this.prisma.advancePayment.findFirst({
      where: { id: advanceId, tenantId },
    });
    if (!advance) throw new NotFoundException('Advance payment not found');
    if (advance.status !== 'PENDING')
      throw new BadRequestException('Advance payment is not pending');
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
    const receivable = await this.prisma.receivable.upsert({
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
    if (input.salesOrderId) {
      await this.prisma.salesOrder.update({
        where: { id: input.salesOrderId },
        data: { receivableTotal: { increment: round2(input.amount) } },
      });
    }
    return receivable;
  }
}
