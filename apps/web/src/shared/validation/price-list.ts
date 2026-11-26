import { z } from 'zod';

export const priceListFormSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio'),
  type: z.enum(['purchase', 'sale']),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, 'Código de moneda inválido'),
});

export type PriceListFormValues = z.infer<typeof priceListFormSchema>;

export const priceListItemFormSchema = z.object({
  productId: z.string().min(1, 'El producto es obligatorio'),
  unitPrice: z.number().min(0, 'El precio debe ser cero o positivo'),
});

export type PriceListItemFormValues = z.infer<typeof priceListItemFormSchema>;
