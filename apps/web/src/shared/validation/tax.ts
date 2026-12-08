import { z } from 'zod';

const positiveAmount = z
  .string()
  .trim()
  .min(1, 'La tasa es obligatoria')
  .refine((value) => Number.isFinite(Number(value)) && Number(value) >= 0, {
    message: 'La tasa debe ser mayor o igual a cero',
  });

export const taxFormSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio'),
  rate: positiveAmount,
  type: z.enum(['VAT', 'TRANSACTION_TAX', 'CONSUMPTION_TAX', 'RETENTION', 'OTHER']),
  country: z.string().trim().min(2, 'El país es obligatorio').max(2),
  code: z.string().trim().optional(),
  localCode: z.string().trim().optional(),
  isActive: z.boolean().optional(),
});

export type TaxFormValues = z.infer<typeof taxFormSchema>;
