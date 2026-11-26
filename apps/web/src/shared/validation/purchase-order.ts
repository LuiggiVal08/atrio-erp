import { z } from 'zod';
import { PARTNER_TAX_REGIMES } from './vendor';

const FRACTIONAL_PRODUCT_UNITS = new Set([
  'm', 'cm', 'mm', 'metro', 'metros', 'centimetro', 'centimetros', 'milimetro', 'milimetros',
  'g', 'kg', 'gramo', 'gramos', 'kilo', 'kilos', 'kilogramo', 'kilogramos', 'lb', 'libra', 'libras',
  'l', 'ml', 'litro', 'litros', 'mililitro', 'mililitros', 'galon', 'galones',
  'tonelada', 'toneladas', 'pulgada', 'pulgadas', 'pie', 'pies',
  'm2', 'm3', 'tubo', 'tubos', 'rollo', 'rollos',
]);

function normalizeUnit(unit?: string | null): string {
  return (unit ?? '')
    .trim()
    .toLowerCase()
    .replace(/[áä]/g, 'a')
    .replace(/[éë]/g, 'e')
    .replace(/[íï]/g, 'i')
    .replace(/[óö]/g, 'o')
    .replace(/[úü]/g, 'u');
}

export function allowsFractionalQuantity(unit?: string | null): boolean {
  return FRACTIONAL_PRODUCT_UNITS.has(normalizeUnit(unit));
}

export function normalizeOrderQuantity(value: number, unit?: string | null): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const rounded = Math.round((value + Number.EPSILON) * 10000) / 10000;
  if (rounded < 1) return 1;
  return allowsFractionalQuantity(unit) ? rounded : Math.floor(rounded);
}

const purchaseOrderLineTaxSchema = z.object({
  taxType: z.string().min(1),
  percentage: z.number().finite().min(0).max(100),
  isWithholding: z.boolean().optional(),
  base: z.enum(['LINE', 'IVA']).optional(),
});

const purchaseOrderLineSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  quantity: z.number().finite().positive(),
  unitCost: z.number().finite().min(0),
  taxRate: z.number().finite().min(0).max(100).optional(),
  discountRate: z.number().finite().min(0).max(100).optional(),
  description: z.string().optional(),
  productSku: z.string().optional(),
  productName: z.string().optional(),
  baseUnit: z.string().optional(),
  supplierId: z.string().nullable().optional(),
  unitOfMeasure: z.string().optional(),
  note: z.string().optional(),
  taxes: z.array(purchaseOrderLineTaxSchema).optional(),
});

export const purchaseOrderFormSchema = z.object({
  vendorId: z.string().min(1, 'Selecciona un proveedor'),
  expectedDate: z.string().min(1, 'La fecha esperada es obligatoria'),
  currency: z.string().length(3).regex(/^[A-Z]{3}$/).optional(),
  status: z.enum(['draft', 'pending', 'issued']).optional(),
  manualRate: z.number().finite().positive().max(1000000).optional(),
  rateReason: z.string().max(500).optional(),
  supplierTaxIdValue: z.string().optional(),
  supplierTaxIdCountry: z.string().length(2).regex(/^[A-Z]{2}$/).optional(),
  supplierTaxIdType: z.string().optional(),
  supplierFiscalCondition: z.string().optional(),
  supplierTaxRegime: z.enum(PARTNER_TAX_REGIMES).optional(),
  paymentTerms: z.string().optional(),
  issueDate: z.string().min(1).optional().or(z.literal('')),
  supplierQuoteReference: z.string().optional(),
  baseCurrency: z.string().length(3).regex(/^[A-Z]{3}$/).optional(),
  baseTotal: z.number().finite().min(0).optional(),
  globalDiscountRate: z.number().finite().min(0).max(100).optional(),
  globalDiscountAmount: z.number().finite().min(0).optional(),
  withholdingAmount: z.number().finite().min(0).optional(),
  supplierNotes: z.string().optional(),
  internalNotes: z.string().optional(),
  lines: z.array(purchaseOrderLineSchema).optional(),
  subtotal: z
    .union([z.number(), z.undefined()])
    .refine((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0, {
      message: 'El subtotal no puede ser negativo.',
    }),
  taxAmount: z
    .union([z.number(), z.undefined()])
    .refine((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0, {
      message: 'El impuesto no puede ser negativo.',
    }),
  notes: z.string(),
}).superRefine((value, ctx) => {
  if (value.manualRate != null && !value.rateReason?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['rateReason'],
      message: 'La tasa manual requiere un motivo.',
    });
  }
});

export type PurchaseOrderFormValues = z.infer<typeof purchaseOrderFormSchema>;

export const purchaseOrderExpectedDateSchema = z.object({
  expectedDate: z.string().min(1, 'La fecha esperada es obligatoria'),
});

export type PurchaseOrderExpectedDateValues = z.infer<
  typeof purchaseOrderExpectedDateSchema
>;
