import { z } from 'zod';
import { SUPPORTED_CURRENCY_CODES } from '@/shared/lib/currency';

export const VENDOR_EMAIL_ERROR_MESSAGE =
  'Ingresa un correo válido (ej. ventas@proveedor.com).';

export const VENDOR_CURRENCIES = SUPPORTED_CURRENCY_CODES;
export const PARTNER_TAX_REGIMES = ['FORMAL', 'ORDINARY', 'SPECIAL', 'PUBLIC'] as const;

const optionalEmail = z.union([
  z.literal(''),
  z.string().trim().pipe(z.email(VENDOR_EMAIL_ERROR_MESSAGE)),
]);

export const vendorFormSchema = z.object({
  legalName: z.string().trim().min(1, 'La razón social es obligatoria'),
  documentId: z.string().trim().min(1, 'El RIF / NIT es obligatorio'),
  identificationType: z.string(),
  ownerIdentificationType: z.string(),
  ownerIdentificationNumber: z.string(),
  firstName: z.string(),
  middleName: z.string(),
  lastName: z.string(),
  secondLastName: z.string(),
  email: optionalEmail,
  phone: z.string(),
  address: z.object({
    country: z.string(),
    state: z.string(),
    city: z.string(),
    addressLine: z.string(),
    reference: z.string(),
  }),
  commercialName: z.string(),
  website: z.string(),
  notes: z.string(),
  paymentTerms: z.string(),
  categoryIds: z.array(z.string()),
  brandIds: z.array(z.string()),
  defaultCurrency: z.union([
    z.literal(''),
    z.string().trim().regex(/^[A-Z]{3}$/, 'Código de moneda inválido'),
  ]),
  taxRegime: z.union([z.literal(''), z.enum(PARTNER_TAX_REGIMES)]),
  deliveryDays: z.number().min(0, 'Los días de entrega no pueden ser negativos').optional(),
});

export type VendorFormValues = z.infer<typeof vendorFormSchema>;
