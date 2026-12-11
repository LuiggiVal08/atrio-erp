import { z } from 'zod';

export const purchaseReturnSchema = z.object({
  orderId: z.string().min(1, 'Selecciona la orden recibida'),
  purchaseOrderLineId: z.string().min(1, 'Selecciona una línea recibida'),
  quantity: z
    .union([z.number(), z.undefined()])
    .refine((value) => typeof value === 'number' && Number.isFinite(value) && value > 0, {
      message: 'La cantidad debe ser mayor que cero.',
    }),
  reasonCode: z.string().min(1, 'Selecciona el motivo'),
  reason: z.string().trim().min(1, 'El detalle es obligatorio'),
  total: z
    .union([z.number(), z.undefined()])
    .refine((value) => typeof value === 'undefined' || (Number.isFinite(value) && value >= 0), {
      message: 'El valor devuelto no puede ser negativo.',
    }),
  supplierCreditNo: z.string(),
  lotNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9\-/.]*$/, 'Lote inválido')
    .optional(),
  serialNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9\-/.]*$/, 'Serial inválido')
    .optional(),
  expirationDate: z
    .union([
      z
        .string()
        .refine(
          (value) => !Number.isNaN(new Date(value).getTime()),
          'Fecha de vencimiento inválida',
        ),
      z.literal(''),
    ])
    .optional(),
});

export type PurchaseReturnValues = z.infer<typeof purchaseReturnSchema>;
