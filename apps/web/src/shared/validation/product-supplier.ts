import { z } from 'zod';

export const productSupplierFormSchema = z.object({
  supplierId: z.string().min(1, 'Selecciona un proveedor'),
  supplierSku: z.string(),
  unitCost: z.number().min(0, 'El costo no puede ser negativo').optional(),
  lastCost: z.number().min(0, 'El último costo no puede ser negativo').optional(),
  leadTimeDays: z.number().int('Usa días enteros').min(0, 'Los días no pueden ser negativos').optional(),
  isPrimary: z.boolean(),
  isActive: z.boolean(),
});

export type ProductSupplierFormValues = z.infer<typeof productSupplierFormSchema>;

export const productSupplierDefaults: ProductSupplierFormValues = {
  supplierId: '',
  supplierSku: '',
  unitCost: undefined,
  lastCost: undefined,
  leadTimeDays: undefined,
  isPrimary: false,
  isActive: true,
};

export function productSupplierPayload(value: ProductSupplierFormValues) {
  return {
    supplierId: value.supplierId,
    supplierSku: value.supplierSku.trim() || null,
    unitCost: value.unitCost ?? null,
    lastCost: value.lastCost ?? null,
    leadTimeDays: value.leadTimeDays ?? null,
    isPrimary: value.isPrimary,
    isActive: value.isActive,
  };
}
