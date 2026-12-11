import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FormAddressInput } from '@/shared/form';

import { FieldProbe, FormHarness } from './harness';

vi.mock('@/shared/hooks/useGeo', () => ({
  useGeoCountries: () => ({ data: [], isPending: false }),
  useGeoStates: () => ({ data: [], isPending: false }),
  useGeoCities: () => ({ data: [], isPending: false }),
}));

afterEach(cleanup);

const initialAddress = {
  country: 'VE',
  state: '',
  city: '',
  stateCode: undefined,
  cityId: undefined,
  addressLine: '',
  reference: '',
  postalCode: '',
};

describe('FormAddressInput', () => {
  it('binds nested address values to the form field', async () => {
    const user = userEvent.setup();
    render(
      <FormHarness defaultValues={{ address: initialAddress }}>
        {(form) => (
          <>
            <FormAddressInput form={form} name="address" label="Dirección" />
            <FieldProbe form={form} name="address" />
          </>
        )}
      </FormHarness>,
    );

    await user.type(screen.getByPlaceholderText('Ciudad / Municipio'), 'Caracas');

    expect(screen.getByTestId('value-address').textContent).toContain('"city":"Caracas"');
  });
});
