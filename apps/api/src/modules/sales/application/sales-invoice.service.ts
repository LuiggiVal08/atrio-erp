import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import {
  PaymentDestinationService,
  type PaymentDestination,
} from '@/modules/cash-payments/application/payment-destination.service';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';

import { SalesRepository } from '../domain/sales.repository.interface';
import { AdvancePaymentService } from './advance-payment.service';
import { CommissionService } from './commission.service';

@Injectable()
export class SalesInvoiceService {
  constructor(
    @Inject('SalesRepository') private readonly repo: SalesRepository,
    private readonly commissionService: CommissionService,
    @Optional() private readonly paymentLines?: PaymentLineService,
    @Optional() private readonly destinations?: PaymentDestinationService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly advances?: AdvancePaymentService,
  ) {}

  async create(data: {
    tenantId: string;
    documentId: string;
    salesOrderId?: string;
    clientId: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: string;
    currencyRate?: number;
    notes?: string;
    dueDate?: Date;
  }) {
    const advanceAppliedTotal =
      data.salesOrderId && this.advances
        ? await this.advances.applyAdvanceDiscount({
            tenantId: data.tenantId,
            salesOrderId: data.salesOrderId,
            documentId: data.documentId,
            total: data.total,
            currency: data.currency,
          })
        : 0;
    const receivableTotal = data.dueDate
      ? Math.round((data.total - advanceAppliedTotal + Number.EPSILON) * 100) / 100
      : 0;
    const invoice = await this.repo.createInvoice({
      ...data,
      advanceAppliedTotal,
      receivableTotal,
      creditDueDate: data.dueDate ?? null,
    });
    if (receivableTotal > 0 && this.advances) {
      await this.advances.openReceivable({
        tenantId: data.tenantId,
        customerId: data.clientId,
        documentId: data.documentId,
        salesOrderId: data.salesOrderId,
        amount: receivableTotal,
        currency: data.currency,
        dueDate: data.dueDate,
      });
    }
    return invoice;
  }

  async findAll(tenantId: string) {
    return this.repo.findInvoicesByTenant(tenantId);
  }

  async findById(id: string) {
    const invoice = await this.repo.findInvoiceById(id);
    if (!invoice) throw new NotFoundException('Sales invoice not found');
    return invoice;
  }

  async approve(id: string) {
    const invoice = await this.repo.findInvoiceById(id);
    if (!invoice) throw new NotFoundException('Sales invoice not found');
    if (invoice.status !== 'pending') throw new Error('Only pending invoices can be approved');
    return this.repo.updateInvoiceStatus(id, 'approved');
  }

  async update(
    id: string,
    data: {
      clientId?: string;
      subtotal?: number;
      taxAmount?: number;
      total?: number;
      currency?: string;
      currencyRate?: number;
      notes?: string;
    },
  ) {
    const invoice = await this.repo.findInvoiceById(id);
    if (!invoice) throw new NotFoundException('Sales invoice not found');
    if (data.total !== undefined && data.total < 0)
      throw new BadRequestException('Total must be >= 0');
    return this.repo.updateInvoice(id, data as any);
  }

  async delete(id: string, tenantId?: string): Promise<void> {
    const invoice = await this.repo.findInvoiceById(id, tenantId);
    if (!invoice) throw new NotFoundException('Sales invoice not found');
    // Guard: reject deletion of posted invoices
    if (invoice.fiscalStatus === 'posted') {
      throw new ConflictException(
        'No se puede eliminar una factura con estado fiscal "posted". Emita una nota de crédito o débito en su lugar.',
      );
    }
    if (tenantId) {
      await this.repo.deleteInvoice(id, tenantId);
    } else {
      await this.repo.deleteInvoice(id);
    }
  }

  async pay(
    id: string,
    paymentMethodId: string,
    options?: { cashSessionId?: string; cashRegisterId?: string; userId?: string },
  ) {
    const invoice = await this.repo.findInvoiceById(id);
    if (!invoice) throw new NotFoundException('Sales invoice not found');
    if (invoice.status === 'paid') throw new BadRequestException('Invoice is already paid');
    if (invoice.status === 'cancelled')
      throw new BadRequestException('Cannot pay a cancelled invoice');

    let destination: PaymentDestination | null = null;
    let registerId = options?.cashRegisterId;
    if (options?.cashSessionId) {
      if (!this.paymentLines || !this.destinations || !this.prisma) {
        throw new BadRequestException('Cash session payments are not available in this context');
      }
      const session = await this.prisma.posSession.findFirst({
        where: { id: options.cashSessionId, tenantId: invoice.tenantId, status: 'open' },
      });
      if (!session) throw new BadRequestException('Cash session not found or already closed');
      registerId = session.cashRegisterId;
      const method = await this.prisma.paymentMethod.findFirst({
        where: { id: paymentMethodId, tenantId: invoice.tenantId },
      });
      destination = await this.destinations.resolve({
        tenantId: invoice.tenantId,
        method: method?.name ?? 'cash',
        cashRegisterId: registerId,
        currency: invoice.currency,
        paymentMethodId,
      });
    }

    const paid = await this.repo.payInvoice(id, paymentMethodId);
    if (destination && this.paymentLines && registerId) {
      const currency = normalizeCurrency(invoice.currency);
      if (destination.type === 'CASH_DRAWER') {
        await this.paymentLines.recordCashEffect({
          tenantId: invoice.tenantId,
          registerId,
          sessionId: options!.cashSessionId,
          currency,
          amount: invoice.total,
          direction: 'in',
          movementType: 'TOP_UP',
          reason: `Cobro de factura ${invoice.documentId}`,
          reference: invoice.documentId,
          referenceType: 'sales_invoice',
          referenceId: invoice.id,
          description: `Sales invoice payment ${invoice.documentId}`,
          userId: options!.userId ?? 'system',
          paymentMethod: destination.type,
        });
      }
      await this.paymentLines.record({
        tenantId: invoice.tenantId,
        documentType: 'sales_invoice',
        documentId: invoice.id,
        cashSessionId: options!.cashSessionId,
        cashRegisterId: registerId,
        lines: [
          {
            method: paymentMethodId,
            destinationType: destination.type,
            destinationId: destination.type === 'CASH_DRAWER' ? null : destination.id,
            paymentMethodId,
            currency,
            amount: invoice.total,
            paymentReference: invoice.documentId,
          },
        ],
      });
    }
    await this.commissionService.createFromInvoice(id);
    return paid;
  }
}
