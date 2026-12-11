import { z } from 'zod';

const PURCHASE_INVOICE_PAYMENT_METHODS = [
  'cash',
  'card',
  'transfer',
  'mobile_payment',
  'digital',
  'point',
  'other',
] as const;

export const purchaseInvoiceLineTaxSchema = z.object({
  taxType: z.string().min(1),
  baseImponible: z.number().finite().min(0),
  percentage: z.number().finite().min(0).max(100),
  amount: z.number().finite().min(0),
  isWithholding: z.boolean().optional(),
  isCreditFiscal: z.boolean().optional(),
});

export const purchaseInvoiceLineSchema = z.object({
  documentLineId: z.string().min(1, 'Selecciona una línea de la orden'),
  quantity: z.number({ message: 'La cantidad es obligatoria' }).finite().positive(),
  unitPrice: z.number({ message: 'El precio es obligatorio' }).finite().min(0),
  taxRate: z.union([z.number().finite().min(0).max(100), z.undefined()]),
  description: z.union([z.string(), z.undefined()]),
  productId: z.union([z.string(), z.undefined()]),
  warehouseId: z.union([z.string(), z.undefined()]),
  unitOfMeasure: z.union([z.string(), z.undefined()]),
  note: z.union([z.string(), z.undefined()]),
  discountRate: z.union([z.number().finite().min(0).max(100), z.undefined()]),
  discountAmount: z.union([z.number().finite().min(0), z.undefined()]),
  lineTotal: z.number().finite().min(0),
  taxes: z.union([z.array(purchaseInvoiceLineTaxSchema), z.undefined()]),
});

export const purchaseInvoiceFormSchema = z.object({
  purchaseOrderId: z.string().min(1),
  invoiceNumber: z.string().trim().min(1, 'El número de factura es obligatorio'),
  controlNumber: z.string().trim(),
  issueDate: z.string().min(1, 'La fecha de emisión es obligatoria'),
  dueDate: z.string(),
  currency: z
    .string()
    .length(3)
    .regex(/^[A-Z]{3}$/, 'Moneda inválida'),
  subtotal: z.number().finite().min(0),
  taxAmount: z.number().finite().min(0),
  withholdingAmount: z.number().finite().min(0),
  total: z.number().finite().min(0),
  notes: z.string(),
  varianceReason: z.string(),
  lines: z.array(purchaseInvoiceLineSchema).min(1, 'Agrega al menos una línea facturable'),
});

export type PurchaseInvoiceFormValues = z.infer<typeof purchaseInvoiceFormSchema>;

export const purchaseInvoiceApproveSchema = z.object({
  varianceReason: z.string(),
});

export type PurchaseInvoiceApproveValues = z.infer<typeof purchaseInvoiceApproveSchema>;

export const purchaseInvoicePaymentSchema = z
  .object({
    cashRegisterId: z.string(),
    bankAccountId: z.string().optional(),
    amount: z.number({ message: 'El monto es obligatorio' }).finite().positive(),
    currency: z
      .string()
      .length(3)
      .regex(/^[A-Z]{3}$/, 'Moneda inválida'),
    paymentReference: z.string().trim().min(1, 'La referencia de pago es obligatoria'),
    paymentMethod: z.enum(PURCHASE_INVOICE_PAYMENT_METHODS, {
      message: 'Selecciona un método de pago',
    }),
    exchangeRate: z.number().finite().positive().optional(),
    rateReason: z.string().trim().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.cashRegisterId && !value.bankAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cashRegisterId'],
        message: 'Selecciona una caja o una cuenta bancaria',
      });
    }
  });

export type PurchaseInvoicePaymentValues = z.infer<typeof purchaseInvoicePaymentSchema>;

export const purchaseInvoiceCreditSchema = z.object({
  amount: z.number({ message: 'El monto es obligatorio' }).finite().positive(),
  reason: z.string().trim().min(1, 'El motivo es obligatorio'),
});

export type PurchaseInvoiceCreditValues = z.infer<typeof purchaseInvoiceCreditSchema>;

export const purchaseInvoiceCancelSchema = z.object({
  reason: z.string().trim().min(1, 'El motivo es obligatorio'),
});

export type PurchaseInvoiceCancelValues = z.infer<typeof purchaseInvoiceCancelSchema>;
