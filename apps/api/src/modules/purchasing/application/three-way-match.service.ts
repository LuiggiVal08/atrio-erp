import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { IPurchasingRepository, PURCHASING_REPOSITORY } from '../domain/purchasing.repository.interface';

export const INVOICE_VARIANCE_PERMISSION = 'purchasing:invoice:approve-variance';

export interface InvoiceMatchTaxInput {
  taxType: string;
  percentage: number;
  amount: number;
  isWithholding?: boolean;
  isCreditFiscal?: boolean;
  baseImponible?: number;
}

export interface InvoiceLineForMatch {
  documentLineId: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  taxes?: InvoiceMatchTaxInput[];
}

export interface InvoiceMatchContext {
  tenantId: string;
  orderId: string;
  lines: InvoiceLineForMatch[];
  permissions: string[];
  varianceReason?: string;
  tx?: Prisma.TransactionClient;
}

export interface InvoiceMatchVariance {
  type: 'PRICE' | 'TAX' | 'WITHHOLDING';
  lineNumber: number;
  taxType?: string;
  expected: number;
  actual: number;
  message: string;
}

export interface InvoiceMatchResult {
  matchStatus: 'matched' | 'blocked';
  matchDetails: Prisma.InputJsonValue;
  creditFiscalAmount: number;
  variances: InvoiceMatchVariance[];
  lines: Array<InvoiceLineForMatch & { matchedQuantity: number }>;
}

@Injectable()
export class ThreeWayMatchService {
  constructor(
    @Inject(PURCHASING_REPOSITORY) private readonly repo: IPurchasingRepository,
    private readonly prisma: PrismaService,
  ) {}

  private round(value: number, places = 4): number {
    const factor = 10 ** places;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  async evaluate(context: InvoiceMatchContext): Promise<InvoiceMatchResult> {
    const db = context.tx ?? this.prisma;
    const tenant = await db.tenant.findUnique({
      where: { id: context.tenantId },
      select: { settings: true },
    });
    const settings = (tenant?.settings ?? {}) as {
      purchasing?: { invoicePriceTolerancePct?: number };
      invoicePriceTolerancePct?: number;
    };
    const configuredTolerance = settings.purchasing?.invoicePriceTolerancePct ?? settings.invoicePriceTolerancePct;
    const tolerancePct = Number.isFinite(configuredTolerance) ? Number(configuredTolerance) : 1;

    const order = await db.purchaseOrder.findFirst({
      where: { id: context.orderId, tenantId: context.tenantId },
      select: { id: true, status: true },
    });
    if (!order) throw new BadRequestException('Purchase order not found');
    if (!['partial', 'received', 'invoiced'].includes(order.status)) {
      throw new BadRequestException('Purchase order must be received before it can be invoiced');
    }

    const orderLines = await this.repo.findOrderLines(context.orderId, context.tenantId, context.tx);
    const alreadyInvoiced = await this.repo.findInvoiceQuantitiesByOrderLines(
      context.tenantId,
      context.lines.map((line) => line.documentLineId),
      context.tx,
    );

    const variances: InvoiceMatchVariance[] = [];
    const matchedLines: InvoiceMatchResult['lines'] = [];
    const requestedQuantities = new Map<string, number>();
    let creditFiscalAmount = 0;

    for (const [index, line] of context.lines.entries()) {
      const lineNumber = index + 1;
      if (!Number.isFinite(line.quantity) || line.quantity <= 0 || new Prisma.Decimal(line.quantity).decimalPlaces() > 4) {
        throw new BadRequestException('Invoice quantities must be positive with at most four decimals');
      }
      if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) {
        throw new BadRequestException('Invoice unit prices must be non-negative');
      }

      const orderLine = orderLines.find((candidate) => candidate.lineId === line.documentLineId);
      if (!orderLine) throw new BadRequestException(`Invoice line ${lineNumber} does not belong to the purchase order`);

      const received = Number(orderLine.receivedQuantity ?? 0);
      const prior = (alreadyInvoiced.get(line.documentLineId) ?? 0) + (requestedQuantities.get(line.documentLineId) ?? 0);
      const available = this.round(received - prior);
      if (available < 0 || line.quantity > available) {
        throw new BadRequestException(
          `Invoice line ${lineNumber} exceeds the net received quantity (available: ${available})`,
        );
      }
      requestedQuantities.set(line.documentLineId, prior + line.quantity - (alreadyInvoiced.get(line.documentLineId) ?? 0));

      const expectedPrice = Number(orderLine.unitPrice ?? 0);
      if (expectedPrice > 0 && line.unitPrice > 0) {
        const priceVariancePct = Math.abs(line.unitPrice - expectedPrice) / expectedPrice * 100;
        if (priceVariancePct > tolerancePct) {
          variances.push({
            type: 'PRICE',
            lineNumber,
            expected: this.round(expectedPrice, 2),
            actual: this.round(line.unitPrice, 2),
            message: `Price variance ${this.round(priceVariancePct, 2)}% exceeds ${tolerancePct}%`,
          });
        }
      }

      const taxes = line.taxes ?? [];
      const expectedTaxes = orderLine.taxes ?? [];
      for (const expectedTax of expectedTaxes.filter((tax) => tax.isWithholding)) {
        const found = taxes.some((tax) => tax.taxType === expectedTax.taxType && Boolean(tax.isWithholding));
        if (!found) {
          variances.push({
            type: 'WITHHOLDING',
            lineNumber,
            taxType: expectedTax.taxType,
            expected: this.round(expectedTax.percentage),
            actual: 0,
            message: `Missing withholding ${expectedTax.taxType}`,
          });
        }
      }
      for (const tax of taxes) {
        const expectedTax = expectedTaxes.find((candidate) =>
          candidate.taxType === tax.taxType && Boolean(candidate.isWithholding) === Boolean(tax.isWithholding));
        if (!expectedTax) {
          variances.push({
            type: 'TAX',
            lineNumber,
            taxType: tax.taxType,
            expected: 0,
            actual: this.round(tax.percentage),
            message: `Unexpected tax ${tax.taxType}`,
          });
        } else if (Math.abs(Number(tax.percentage) - expectedTax.percentage) > 0.0001) {
          variances.push({
            type: tax.isWithholding ? 'WITHHOLDING' : 'TAX',
            lineNumber,
            taxType: tax.taxType,
            expected: this.round(expectedTax.percentage),
            actual: this.round(tax.percentage),
            message: `${tax.taxType} percentage differs from the purchase order`,
          });
        }
        const creditable = tax.isCreditFiscal || (tax.taxType === 'IVA_DEBIT' && !tax.isWithholding);
        if (creditable) creditFiscalAmount += Number(tax.amount ?? 0);
      }

      matchedLines.push({ ...line, matchedQuantity: line.quantity });
    }

    if (variances.length &&
      (!context.permissions.includes(INVOICE_VARIANCE_PERMISSION) || !context.varianceReason?.trim())) {
      throw new BadRequestException(
        `Three-way match variance requires ${INVOICE_VARIANCE_PERMISSION} and a variance reason`,
      );
    }

    return {
      matchStatus: variances.length ? 'blocked' : 'matched',
      matchDetails: {
        tolerancePct,
        variances,
        checkedAt: new Date().toISOString(),
      } as unknown as Prisma.InputJsonValue,
      creditFiscalAmount: this.round(creditFiscalAmount, 2),
      variances,
      lines: matchedLines,
    };
  }
}
