import { z } from 'zod';

export const addressFormSchema = z.object({
  country: z.string().trim().length(2, 'Selecciona un país'),
  state: z.string().max(100, 'Máximo 100 caracteres'),
  city: z.string().max(100, 'Máximo 100 caracteres'),
  stateCode: z.string().max(16).optional(),
  cityId: z.string().optional(),
  addressLine: z.string().max(200, 'Máximo 200 caracteres'),
  reference: z.string().max(200, 'Máximo 200 caracteres'),
  postalCode: z.string().max(20, 'Máximo 20 caracteres'),
});

export const emptyAddressValues: z.infer<typeof addressFormSchema> = {
  country: 'VE',
  state: '',
  city: '',
  stateCode: undefined,
  cityId: undefined,
  addressLine: '',
  reference: '',
  postalCode: '',
};

export type AddressFormValues = z.infer<typeof addressFormSchema>;
