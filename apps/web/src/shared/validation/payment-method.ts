import { z } from 'zod';

export const PAYMENT_METHOD_TYPES = ['CASH', 'TRANSFER', 'CARD_POS', 'DIGITAL', 'OTHER'] as const;
export const PAYMENT_DESTINATION_TYPES = ['CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET'] as const;

const destinationsForType: Record<
  (typeof PAYMENT_METHOD_TYPES)[number],
  (typeof PAYMENT_DESTINATION_TYPES)[number][]
> = {
  CASH: ['CASH_DRAWER'],
  TRANSFER: ['BANK_ACCOUNT'],
  CARD_POS: ['BANK_ACCOUNT'],
  DIGITAL: ['BANK_ACCOUNT', 'WALLET'],
  OTHER: [...PAYMENT_DESTINATION_TYPES],
};

export const paymentMethodFormSchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre es obligatorio'),
    type: z.enum(PAYMENT_METHOD_TYPES),
    destinationType: z.enum(PAYMENT_DESTINATION_TYPES),
    commissionPercent: z
      .number()
      .min(0, 'La comisión debe estar entre 0 % y 100 %')
      .max(100, 'La comisión debe estar entre 0 % y 100 %')
      .optional(),
    defaultAccountId: z.string().optional(),
    defaultWalletId: z.string().optional(),
    isActive: z.boolean(),
    applyTransactionTax: z.boolean().optional(),
    transactionTaxId: z.string().optional(),
  })
  .refine((value) => destinationsForType[value.type].includes(value.destinationType), {
    message: 'El destino no es coherente con el tipo de método',
    path: ['destinationType'],
  })
  .refine((value) => !value.applyTransactionTax || !!value.transactionTaxId, {
    message: 'Selecciona el impuesto de transacción',
    path: ['transactionTaxId'],
  })
  .refine((value) => !value.defaultAccountId || value.destinationType === 'BANK_ACCOUNT', {
    message: 'La cuenta por defecto solo aplica a Cuenta bancaria',
    path: ['defaultAccountId'],
  })
  .refine((value) => !value.defaultWalletId || value.destinationType === 'WALLET', {
    message: 'La billetera por defecto solo aplica a Billetera',
    path: ['defaultWalletId'],
  });

export type PaymentMethodFormValues = z.infer<typeof paymentMethodFormSchema>;
