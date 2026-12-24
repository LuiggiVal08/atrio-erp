import { z } from 'zod';

export const addressFormSchema = z
  .object({
    country: z.string().trim().length(2, 'Selecciona un país'),
    state: z.string().max(100, 'Máximo 100 caracteres'),
    city: z.string().max(100, 'Máximo 100 caracteres'),
    stateCode: z.string().max(16).optional(),
    cityId: z.string().optional(),
    addressLine: z.string().max(200, 'Máximo 200 caracteres'),
    reference: z.string().max(200, 'Máximo 200 caracteres'),
    postalCode: z.string().max(20, 'Máximo 20 caracteres'),
    latitude: z
      .number()
      .min(-90, 'La latitud debe estar entre -90 y 90')
      .max(90, 'La latitud debe estar entre -90 y 90')
      .optional(),
    longitude: z
      .number()
      .min(-180, 'La longitud debe estar entre -180 y 180')
      .max(180, 'La longitud debe estar entre -180 y 180')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.latitude === undefined) !== (value.longitude === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: 'Ingresa latitud y longitud juntas o deja ambas vacías',
      });
    }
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
  latitude: undefined,
  longitude: undefined,
};

export type AddressFormValues = z.infer<typeof addressFormSchema>;
