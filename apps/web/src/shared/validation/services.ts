import { z } from 'zod';

const currency = z.string().regex(/^[A-Z]{3}$/, 'Selecciona una moneda válida');
const positiveAmount = z.custom<number>(
  (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
  'El monto debe ser mayor a cero',
);
const optionalAmount = z
  .custom<number>(
    (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0,
    'Ingresa un monto válido',
  )
  .optional();

export const periodicityOptions = [
  'MONTHLY',
  'QUARTERLY',
  'SEMIANNUAL',
  'ANNUAL',
  'ONE_TIME',
] as const;
export const paymentMethodOptions = [
  'cash',
  'card',
  'transfer',
  'mobile_payment',
  'digital',
  'point',
  'other',
  'external',
] as const;
export const paymentDestinationOptions = [
  'CASH_DRAWER',
  'BANK_ACCOUNT',
  'WALLET',
  'EXTERNAL',
] as const;

export const serviceFormSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio').max(120),
  currency,
  periodicity: z.enum(periodicityOptions).optional(),
  defaultAmount: optionalAmount,
  branchId: z.string().optional(),
  partnerId: z.string().optional(),
});

export type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export const billFormSchema = z.object({
  serviceId: z.string().min(1, 'Selecciona un servicio'),
  period: z.string().min(1, 'Indica el período').max(60),
  amount: positiveAmount,
  currency,
  dueDate: z.string().optional(),
  branchId: z.string().optional(),
  partnerId: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export type BillFormValues = z.infer<typeof billFormSchema>;

export const payBillFormSchema = z.object({
  amount: positiveAmount,
  currency,
  paymentMethod: z.enum(paymentMethodOptions),
  destinationType: z.enum(paymentDestinationOptions),
  destinationId: z.string().optional(),
  cashRegisterId: z.string().optional(),
  paymentReference: z.string().max(120).optional(),
  exchangeRate: z.number().positive('La tasa debe ser mayor a cero').optional(),
  rateReason: z.string().max(200).optional(),
});

export type PayBillFormValues = z.infer<typeof payBillFormSchema>;

export const quickPaymentFormSchema = payBillFormSchema.extend({
  serviceId: z.string().optional(),
  name: z.string().max(120).optional(),
  period: z.string().min(1, 'Indica el período').max(60),
  defaultAmount: optionalAmount,
  partnerId: z.string().optional(),
  branchId: z.string().optional(),
  dueDate: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export type QuickPaymentFormValues = z.infer<typeof quickPaymentFormSchema>;
