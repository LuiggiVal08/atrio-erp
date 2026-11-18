import { z } from 'zod';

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

export const purchaseOrderFormSchema = z.object({
  vendorId: z.string().min(1, 'Selecciona un proveedor'),
  expectedDate: z.string().min(1, 'La fecha esperada es obligatoria'),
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
});

export type PurchaseOrderFormValues = z.infer<typeof purchaseOrderFormSchema>;

export const purchaseOrderExpectedDateSchema = z.object({
  expectedDate: z.string().min(1, 'La fecha esperada es obligatoria'),
});

export type PurchaseOrderExpectedDateValues = z.infer<
  typeof purchaseOrderExpectedDateSchema
>;
