import { describe, expect, it } from 'vitest';

import { addressFormSchema, emptyAddressValues } from '@/shared/validation/address';

const validAddress = {
  ...emptyAddressValues,
  country: 'VE',
  state: 'Distrito Capital',
  city: 'Caracas',
  addressLine: 'Av. Principal',
};

describe('address coordinates validation', () => {
  it('accepts an address without coordinates', () => {
    expect(addressFormSchema.safeParse(validAddress).success).toBe(true);
  });

  it('accepts valid latitude and longitude', () => {
    const result = addressFormSchema.safeParse({
      ...validAddress,
      latitude: 10.4806,
      longitude: -66.9036,
    });
    expect(result.success).toBe(true);
  });

  it('rejects only one coordinate', () => {
    const result = addressFormSchema.safeParse({ ...validAddress, latitude: 10.4806 });
    expect(result.success).toBe(false);
  });

  it.each([
    { latitude: 91, longitude: -66 },
    { latitude: -91, longitude: -66 },
    { latitude: 10, longitude: 181 },
    { latitude: 10, longitude: -181 },
  ])('rejects out-of-range coordinates %o', ({ latitude, longitude }) => {
    const result = addressFormSchema.safeParse({
      ...validAddress,
      latitude,
      longitude,
    });
    expect(result.success).toBe(false);
  });
});
