import { z } from 'zod';

export const priceListFormSchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre es obligatorio'),
    vendorId: z.string().min(1, 'El proveedor es obligatorio'),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, 'Código de moneda inválido'),
    validFrom: z.string().optional(),
    validTo: z.string().optional(),
    isActive: z.boolean(),
  })
  .refine((values) => !values.validFrom || !values.validTo || values.validFrom <= values.validTo, {
    message: 'La vigencia final debe ser posterior al inicio',
    path: ['validTo'],
  });

export type PriceListFormValues = z.infer<typeof priceListFormSchema>;

export const priceListItemFormSchema = z.object({
  productId: z.string().min(1, 'El producto es obligatorio'),
  unitPrice: z.number().min(0, 'El precio debe ser cero o positivo'),
  purchaseUnit: z.string().trim().min(1, 'La unidad de compra es obligatoria'),
  conversionFactor: z.number().positive('La conversión debe ser mayor que cero'),
  minQuantity: z
    .number()
    .min(0, 'La cantidad mínima debe ser cero o positiva')
    .optional()
    .nullable(),
});

export type PriceListItemFormValues = z.infer<typeof priceListItemFormSchema>;
