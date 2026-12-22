import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export interface NormalizedSupplier {
  name: string | null;
  taxId: string | null;
  taxIdType: string | null;
  taxIdCountry: string | null;
  matchedPartnerId: string | null;
  matchScore: number;
}

export interface NormalizedLine {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  taxRate: number | null;
  lineTotal: number | null;
  matchedProductId: string | null;
  matchScore: number;
}

export interface NormalizedDraft {
  supplier: NormalizedSupplier;
  invoice: {
    invoiceNumber: string | null;
    controlNumber: string | null;
    issueDate: string | null;
    dueDate: string | null;
    currency: string | null;
    exchangeRate: number | null;
  };
  totals: {
    subtotal: number | null;
    taxAmount: number | null;
    discountAmount: number | null;
    withholdingAmount: number | null;
    total: number | null;
  };
  lines: NormalizedLine[];
  warnings: string[];
  confidence: number | null;
}

@Injectable()
export class InvoiceNormalizationService {
  constructor(private readonly prisma: PrismaService) {}

  async normalize(
    tenantId: string,
    fields: Record<string, unknown>,
    confidence: number | null,
  ): Promise<NormalizedDraft> {
    const supplierRaw = this.obj(fields.supplier);
    const invoiceRaw = this.obj(fields.invoice);
    const totalsRaw = this.obj(fields.totals);
    const linesRaw = Array.isArray(fields.lines) ? fields.lines : [];

    const warnings: string[] = [];

    const supplier: NormalizedSupplier = {
      name: this.str(supplierRaw.name),
      taxId: this.str(supplierRaw.taxId),
      taxIdType: this.str(supplierRaw.taxIdType),
      taxIdCountry: this.str(supplierRaw.taxIdCountry),
      matchedPartnerId: null,
      matchScore: 0,
    };

    if (supplier.taxId) {
      const byTaxId = await this.prisma.partner.findFirst({
        where: { tenantId, deletedAt: null, taxIdValue: supplier.taxId },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (byTaxId) {
        supplier.matchedPartnerId = byTaxId.id;
        supplier.matchScore = 1;
      }
    }
    if (!supplier.matchedPartnerId && supplier.name) {
      const byName = await this.prisma.partner.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          legalName: { contains: supplier.name, mode: 'insensitive' },
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (byName) {
        supplier.matchedPartnerId = byName.id;
        supplier.matchScore = 0.5;
      }
    }
    if (!supplier.matchedPartnerId) {
      warnings.push('supplier_not_matched');
    }

    const lines: NormalizedLine[] = [];
    for (const raw of linesRaw) {
      const line = this.obj(raw);
      const description = this.str(line.description);
      const normalized: NormalizedLine = {
        description,
        quantity: this.num(line.quantity),
        unitPrice: this.num(line.unitPrice),
        taxRate: this.num(line.taxRate),
        lineTotal: this.num(line.lineTotal),
        matchedProductId: null,
        matchScore: 0,
      };

      if (description) {
        const match = await this.matchProduct(tenantId, description);
        if (match) {
          normalized.matchedProductId = match.id;
          normalized.matchScore = match.score;
        }
      }
      if (!normalized.matchedProductId) {
        warnings.push(`product_not_matched:${description ?? 'unknown'}`);
      }
      lines.push(normalized);
    }

    if (lines.length === 0) {
      warnings.push('no_lines_extracted');
    }

    const currency = this.str(invoiceRaw.currency);
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      warnings.push('currency_not_iso4217');
    }

    return {
      supplier,
      invoice: {
        invoiceNumber: this.str(invoiceRaw.invoiceNumber),
        controlNumber: this.str(invoiceRaw.controlNumber),
        issueDate: this.date(invoiceRaw.issueDate),
        dueDate: this.date(invoiceRaw.dueDate),
        currency,
        exchangeRate: this.num(invoiceRaw.exchangeRate),
      },
      totals: {
        subtotal: this.num(totalsRaw.subtotal),
        taxAmount: this.num(totalsRaw.taxAmount),
        discountAmount: this.num(totalsRaw.discountAmount),
        withholdingAmount: this.num(totalsRaw.withholdingAmount),
        total: this.num(totalsRaw.total),
      },
      lines,
      warnings,
      confidence,
    };
  }

  private async matchProduct(
    tenantId: string,
    description: string,
  ): Promise<{ id: string; score: number } | null> {
    const exact = await this.prisma.product.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        OR: [{ sku: description }, { barcode: description }],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (exact) return { id: exact.id, score: 1 };

    const bySupplierSku = await this.prisma.product.findFirst({
      where: { tenantId, deletedAt: null, supplierSku: description },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (bySupplierSku) return { id: bySupplierSku.id, score: 0.8 };

    const byName = await this.prisma.product.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        name: { contains: description, mode: 'insensitive' },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (byName) return { id: byName.id, score: 0.5 };

    return null;
  }

  private obj(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private str(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
  }

  private num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'string') return null;

    let text = value.trim().replace(/\s/g, '');
    if (text === '') return null;

    const lastComma = text.lastIndexOf(',');
    const lastDot = text.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
      // Whichever separator comes last is the decimal one.
      text =
        lastComma > lastDot
          ? text.replace(/\./g, '').replace(',', '.')
          : text.replace(/,/g, '');
    } else if (lastComma > -1) {
      const decimals = text.length - lastComma - 1;
      // Money uses two decimals; a single three-digit group is a thousands separator.
      text = decimals === 3 ? text.replace(',', '') : text.replace(',', '.');
    }

    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private date(value: unknown): string | null {
    const str = this.str(value);
    if (!str) return null;
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().slice(0, 10);
  }
}
