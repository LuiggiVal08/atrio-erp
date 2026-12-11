import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FormCombobox } from '@/shared/form';

import { FieldProbe, FormHarness } from './harness';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

afterEach(cleanup);

const options = [
  { id: 'cat-1', name: 'Categoría General' },
  { id: 'cat-2', name: 'Herramientas' },
];

describe('FormCombobox', () => {
  it('binds the selected option to the form field', async () => {
    const user = userEvent.setup();
    render(
      <FormHarness defaultValues={{ categoryId: '' }}>
        {(form) => (
          <>
            <FormCombobox form={form} name="categoryId" label="Categoría" options={options} />
            <FieldProbe form={form} name="categoryId" />
          </>
        )}
      </FormHarness>,
    );

    await user.click(screen.getByRole('combobox', { name: 'Categoría' }));
    await user.click(screen.getByRole('option', { name: 'Herramientas' }));

    expect(screen.getByTestId('value-categoryId').textContent).toBe('"cat-2"');
  });

  it('forwards remote searches and renders server options with badges and loading state', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const remoteOptions = [
      {
        id: 'remote-1',
        name: 'Producto remoto',
        badge: 'Vinculado al proveedor',
      },
    ];
    render(
      <FormHarness defaultValues={{ productId: '' }}>
        {(form) => (
          <FormCombobox
            form={form}
            name="productId"
            label="Producto"
            options={remoteOptions}
            onSearch={onSearch}
            loading
          />
        )}
      </FormHarness>,
    );

    const combo = screen.getByRole('combobox', { name: 'Producto' });
    await user.click(combo);
    await user.type(combo, 'P-999');

    expect(onSearch).toHaveBeenCalledWith('P-999');
    expect(screen.getByRole('option', { name: /Producto remoto/ })).toBeTruthy();
    expect(screen.getByText('Vinculado al proveedor')).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
