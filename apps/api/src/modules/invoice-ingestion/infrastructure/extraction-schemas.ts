import { z } from 'zod';

import type { InvoiceScanSourceType } from '../domain/invoice-scan.entity';

/**
 * Typed Zod schemas for AI vision extraction results, per scan source type.
 *
 * Schemas validate the minimum fields the normalization pipeline needs
 * (supplier/invoice/totals/lines for invoices; supplier/totals for receipts).
 * Unknown keys are tolerated by validation and preserved in the raw payload
 * (the adapter validates with the schema but keeps the original object).
 */

const shortText = (max: number) => z.string().min(1).max(max);

const supplierSchema = z.object({
  name: shortText(256),
  taxId: z.string().max(64).optional(),
  taxIdType: z.string().max(32).optional(),
  taxIdCountry: z.string().max(8).optional(),
});

const money = z.number().min(0);

const totalsSchema = z.object({
  subtotal: money.optional(),
  taxAmount: money.optional(),
  discountAmount: money.optional(),
  withholdingAmount: money.optional(),
  total: money,
});

const invoiceInfoSchema = z.object({
  invoiceNumber: shortText(64),
  controlNumber: z.string().max(64).optional(),
  issueDate: z.string().min(4).max(40),
  dueDate: z.string().max(40).optional(),
  currency: z.string().regex(/^[A-Za-z]{3}$/),
  exchangeRate: z.number().positive().optional(),
});

const lineSchema = z.object({
  description: shortText(512),
  quantity: z.number().min(0).optional(),
  unitPrice: z.number().min(0).optional(),
  taxRate: z.number().min(0).optional(),
  lineTotal: z.number().min(0).optional(),
});

export const INVOICE_EXTRACTION_SCHEMA = z.object({
  supplier: supplierSchema,
  invoice: invoiceInfoSchema,
  totals: totalsSchema,
  lines: z.array(lineSchema).max(500),
});

export const RECEIPT_EXTRACTION_SCHEMA = z.object({
  supplier: supplierSchema,
  totals: totalsSchema,
  currency: z.string().regex(/^[A-Za-z]{3}$/),
  issuedAt: z.string().min(4).max(40).optional(),
  lines: z.array(lineSchema).max(500).optional(),
});

/** Returns the extraction schema for the given scan source type. */
export function getExtractionSchema(
  sourceType: InvoiceScanSourceType,
):
  | typeof INVOICE_EXTRACTION_SCHEMA
  | typeof RECEIPT_EXTRACTION_SCHEMA {
  return sourceType === 'RECEIPT' ? RECEIPT_EXTRACTION_SCHEMA : INVOICE_EXTRACTION_SCHEMA;
}
