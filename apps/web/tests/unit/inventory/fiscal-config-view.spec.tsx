import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FiscalConfigView } from '@/modules/localization/views/FiscalConfigView';

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('@/modules/localization/hooks/useTaxes', () => ({
  TAX_TYPES: ['VAT', 'TRANSACTION_TAX', 'CONSUMPTION_TAX', 'RETENTION', 'OTHER'],
  useTaxes: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  }),
  useCreateTax: () => ({ mutate: vi.fn(), mutateAsync, isPending: false }),
  useUpdateTax: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));

function openCreateDrawer() {
  fireEvent.click(screen.getByRole('button', { name: 'Crear impuesto' }));
}

describe('FiscalConfigView', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('creates a tax storing the rate as a percentage and its codes', async () => {
    mutateAsync.mockResolvedValueOnce({ id: 'tax-1' });
    render(<FiscalConfigView />);
    openCreateDrawer();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'IVA General' } });
    fireEvent.change(screen.getByLabelText('Tasa %'), { target: { value: '16' } });
    fireEvent.change(screen.getByLabelText('País'), { target: { value: 'VE' } });
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'VE_IVA_16' } });
    fireEvent.change(screen.getByLabelText('Código local'), { target: { value: 'G' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        name: 'IVA General',
        rate: 16,
        type: 'VAT',
        country: 'VE',
        code: 'VE_IVA_16',
        localCode: 'G',
      }),
    );
  });

  it('retains the entered values and shows the error when saving fails', async () => {
    mutateAsync.mockRejectedValueOnce({ response: { data: { message: 'No se pudo guardar' } } });
    render(<FiscalConfigView />);
    openCreateDrawer();

    const name = screen.getByLabelText('Nombre') as HTMLInputElement;
    const rate = screen.getByLabelText('Tasa %') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'IVA' } });
    fireEvent.change(rate, { target: { value: '16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('No se pudo guardar'),
    );
    expect(name.value).toBe('IVA');
    expect(rate.value).toBe('16');
  });

  it('uses the semantic error text token for save failures', async () => {
    mutateAsync.mockRejectedValueOnce({ response: { data: { message: 'No se pudo guardar' } } });
    render(<FiscalConfigView />);
    openCreateDrawer();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'IVA' } });
    fireEvent.change(screen.getByLabelText('Tasa %'), { target: { value: '16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() => expect(screen.getByRole('alert').className).toContain('text-error'));
    expect(screen.getByRole('alert').className).not.toContain('text-red-500');
  });
});
