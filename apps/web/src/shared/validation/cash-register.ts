import { z } from 'zod';

export const cashRegisterFormSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio'),
  location: z.string(),
  branchId: z.string().optional(),
  code: z.string().optional(),
  isActive: z.boolean(),
});

export type CashRegisterFormValues = z.infer<typeof cashRegisterFormSchema>;
