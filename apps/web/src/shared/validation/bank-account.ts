import { z } from 'zod';

export const accountKindSchema = z.enum(['BANK', 'WALLET']);
export type AccountKind = z.infer<typeof accountKindSchema>;

export const bankAccountFormSchema = z
  .object({
    kind: accountKindSchema,
    name: z.string().trim().min(1, 'El nombre es obligatorio'),
    currency: z.string().regex(/^[A-Z]{3}$/),
    isActive: z.boolean(),
    accountNumber: z.string().trim().optional(),
    bankName: z.string().trim().optional(),
    accountType: z.enum(['checking', 'savings', 'cash']).optional(),
    provider: z.enum(['ZELLE', 'ZINLI', 'PAYPAL', 'OTHER']).optional(),
    reference: z.string().trim().optional(),
  })
  .refine(
    (value) => value.kind !== 'BANK'
      || (!!value.accountNumber && !!value.bankName && !!value.accountType),
    {
      message: 'Completa banco, número de cuenta y tipo',
      path: ['bankName'],
    },
  )
  .refine(
    (value) => value.kind !== 'WALLET' || !!value.provider,
    { message: 'Selecciona el proveedor', path: ['provider'] },
  );

export type BankAccountFormValues = z.infer<typeof bankAccountFormSchema>;
