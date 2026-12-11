import { z } from 'zod';

export const productSupplierFormSchema = z.object({
  supplierId: z.string().min(1, 'Selecciona un proveedor'),
  supplierSku: z.string(),
  leadTimeDays: z
    .number()
    .int('Usa días enteros')
    .min(0, 'Los días no pueden ser negativos')
    .optional(),
  isPrimary: z.boolean(),
  isActive: z.boolean(),
});

export type ProductSupplierFormValues = z.infer<typeof productSupplierFormSchema>;

export const productSupplierDefaults: ProductSupplierFormValues = {
  supplierId: '',
  supplierSku: '',
  leadTimeDays: undefined,
  isPrimary: false,
  isActive: true,
};

export function productSupplierPayload(value: ProductSupplierFormValues) {
  return {
    supplierId: value.supplierId,
    supplierSku: value.supplierSku.trim() || null,
    leadTimeDays: value.leadTimeDays ?? null,
    isPrimary: value.isPrimary,
    isActive: value.isActive,
  };
}
