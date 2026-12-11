import { createHash } from 'node:crypto';

export const CANONICAL_SCHEMA_VERSION = 1;

export type FiscalNumberish = number | string | { toString(): string };

export interface CanonicalIssuer {
  countryCode: string;
  taxId: string;
  legalName: string;
}

export interface CanonicalRecipient {
  taxId: string;
  identificationType: string | null;
  legalName: string;
  contributorType: string | null;
}

export interface CanonicalFiscalLine {
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxCode: string | null;
  taxLocalCode: string | null;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
  taxLiability: string | null;
}

export interface CanonicalFiscalTax {
  taxType: string;
  baseAmount: number;
  rate: number;
  amount: number;
  isWithholding: boolean;
}

export interface CanonicalPaymentMeans {
  code: string;
  meansName?: string | null;
  dueDate?: string | null;
  paymentId?: string | null;
}

export interface CanonicalFiscalPayload {
  schemaVersion: number;
  tenantId: string;
  documentId: string;
  documentNumber: string;
  documentType: string;
  issuedAt: string;
  branchId: string | null;
  issuer: CanonicalIssuer;
  recipient: CanonicalRecipient;
  currency: string;
  exchangeRate: number | null;
  currencyDecimals: number;
  paymentMeans?: CanonicalPaymentMeans | null;
  lines: CanonicalFiscalLine[];
  taxes: CanonicalFiscalTax[];
  totals: {
    subtotal: number;
    exemptTotal: number;
    nonTaxableTotal: number;
    taxTotal: number;
    transactionTaxTotal: number;
    grandTotal: number;
  };
  previousDocument: {
    documentId: string;
    documentNumber: string;
    documentType: string;
    fiscalNumber: string | null;
    cufe?: string | null;
    issuedAt?: string | null;
  } | null;
  idempotencyKey: string;
}

export interface FiscalDocumentSource {
  tenantId: string;
  documentId: string;
  documentNumber: string;
  documentType: string;
  issuedAt: Date | string;
  branchId?: string | null;
  tenant: {
    countryCode: string;
    legalName: string;
    taxId: string;
    fiscalDriverKey?: string | null;
  };
  recipient: {
    taxId: string;
    identificationType?: string | null;
    legalName: string;
    contributorType?: string | null;
  };
  currency: string;
  exchangeRate: FiscalNumberish | null;
  currencyDecimals?: number;
  paymentMeans?: CanonicalPaymentMeans | null;
  lines: Array<{
    lineNumber: number;
    description: string;
    quantity: FiscalNumberish;
    unitPrice: FiscalNumberish;
    taxRate: FiscalNumberish;
    taxCode?: string | null;
    taxLocalCode?: string | null;
    discountAmount: FiscalNumberish;
    taxAmount: FiscalNumberish;
    lineTotal: FiscalNumberish;
    taxLiability?: string | null;
  }>;
  taxes: Array<{
    taxType: string;
    baseAmount: FiscalNumberish;
    rate: FiscalNumberish;
    amount: FiscalNumberish;
    isWithholding: boolean;
  }>;
  totals: {
    subtotal: FiscalNumberish;
    exemptTotal: FiscalNumberish;
    nonTaxableTotal: FiscalNumberish;
    taxTotal: FiscalNumberish;
    transactionTaxTotal: FiscalNumberish;
    grandTotal: FiscalNumberish;
  };
  originalDocument?: {
    documentId: string;
    documentNumber: string;
    documentType: string;
    fiscalNumber?: string | null;
    cufe?: string | null;
    issuedAt?: Date | string | null;
  } | null;
  idempotencyKey: string;
}

const PRECISION = 10_000;

function numeric(value: FiscalNumberish | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'number' ? value : Number(value.toString());
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid fiscal numeric value: ${String(value)}`);
  }
  return Math.round((parsed + Number.EPSILON) * PRECISION) / PRECISION;
}

function required(value: FiscalNumberish): number {
  const result = numeric(value);
  if (result === null) throw new Error('Required fiscal numeric value is missing');
  return result;
}

export function assembleCanonicalFiscalDocument(source: FiscalDocumentSource): {
  payload: CanonicalFiscalPayload;
  hash: string;
} {
  const payload: CanonicalFiscalPayload = {
    schemaVersion: CANONICAL_SCHEMA_VERSION,
    tenantId: source.tenantId,
    documentId: source.documentId,
    documentNumber: source.documentNumber,
    documentType: source.documentType,
    issuedAt: new Date(source.issuedAt).toISOString(),
    branchId: source.branchId ?? null,
    issuer: {
      countryCode: source.tenant.countryCode.toUpperCase(),
      taxId: source.tenant.taxId,
      legalName: source.tenant.legalName,
    },
    recipient: {
      taxId: source.recipient.taxId,
      identificationType: source.recipient.identificationType ?? null,
      legalName: source.recipient.legalName,
      contributorType: source.recipient.contributorType ?? null,
    },
    currency: source.currency,
    exchangeRate: numeric(source.exchangeRate),
    currencyDecimals: source.currencyDecimals ?? 2,
    paymentMeans: source.paymentMeans
      ? {
          code: source.paymentMeans.code,
          meansName: source.paymentMeans.meansName ?? null,
          dueDate: source.paymentMeans.dueDate ?? null,
          paymentId: source.paymentMeans.paymentId ?? null,
        }
      : null,
    lines: source.lines.map((line) => ({
      lineNumber: line.lineNumber,
      description: line.description,
      quantity: required(line.quantity),
      unitPrice: required(line.unitPrice),
      taxRate: required(line.taxRate),
      taxCode: line.taxCode ?? null,
      taxLocalCode: line.taxLocalCode ?? null,
      discountAmount: required(line.discountAmount),
      taxAmount: required(line.taxAmount),
      lineTotal: required(line.lineTotal),
      taxLiability: line.taxLiability ?? null,
    })),
    taxes: source.taxes.map((tax) => ({
      taxType: tax.taxType,
      baseAmount: required(tax.baseAmount),
      rate: required(tax.rate),
      amount: required(tax.amount),
      isWithholding: tax.isWithholding,
    })),
    totals: {
      subtotal: required(source.totals.subtotal),
      exemptTotal: required(source.totals.exemptTotal),
      nonTaxableTotal: required(source.totals.nonTaxableTotal),
      taxTotal: required(source.totals.taxTotal),
      transactionTaxTotal: required(source.totals.transactionTaxTotal),
      grandTotal: required(source.totals.grandTotal),
    },
    previousDocument: source.originalDocument
      ? {
          documentId: source.originalDocument.documentId,
          documentNumber: source.originalDocument.documentNumber,
          documentType: source.originalDocument.documentType,
          fiscalNumber: source.originalDocument.fiscalNumber ?? null,
          cufe: source.originalDocument.cufe ?? null,
          issuedAt: source.originalDocument.issuedAt
            ? new Date(source.originalDocument.issuedAt).toISOString()
            : null,
        }
      : null,
    idempotencyKey: source.idempotencyKey,
  };

  return {
    payload,
    hash: createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
  };
}
