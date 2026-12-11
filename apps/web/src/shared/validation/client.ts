import { z } from 'zod';

import { addressFormSchema } from './address';

const optionalEmail = z.union([
  z.literal(''),
  z.string().trim().pipe(z.email('El correo no es válido')),
]);

export const clientFormSchema = z.object({
  legalName: z.string().trim().min(1, 'La razón social es obligatoria'),
  documentId: z.string().trim().min(1, 'El documento es obligatorio'),
  identificationType: z.string(),
  firstName: z.string(),
  middleName: z.string(),
  lastName: z.string(),
  secondLastName: z.string(),
  email: optionalEmail,
  phone: z.string(),
  address: addressFormSchema,
});

export type ClientFormValues = z.infer<typeof clientFormSchema>;
