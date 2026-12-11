import { z } from 'zod';

export const productionEntryFormSchema = z.object({
  warehouseId: z.string().uuid(),
  kind: z.enum(['CONSUMPTION', 'OUTPUT']),
  operationKey: z.string().trim().max(120).optional(),
  notes: z.string().max(1000).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().positive(),
        unitCost: z.coerce.number().min(0).default(0),
      }),
    )
    .min(1),
});

export type ProductionEntryFormValues = z.input<typeof productionEntryFormSchema>;

export const productionEntryDefaults: ProductionEntryFormValues = {
  warehouseId: '',
  kind: 'CONSUMPTION',
  operationKey: '',
  notes: '',
  lines: [{ productId: '', quantity: 1, unitCost: 0 }],
};
