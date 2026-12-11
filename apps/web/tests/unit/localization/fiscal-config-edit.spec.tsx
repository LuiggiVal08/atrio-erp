import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Tax } from '@/modules/localization/hooks/useTaxes';
import { FiscalConfigView } from '@/modules/localization/views/FiscalConfigView';

const { createMutateAsync, updateMutateAsync } = vi.hoisted(() => ({
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
}));

const sampleTaxes: Tax[] = [
  {
    id: 'tax-1',
    name: 'IVA General',
    rate: 16,
    type: 'VAT',
    country: 'VE',
    code: 'VE_IVA_16',
    localCode: 'G',
    isActive: true,
  },
  {
    id: 'tax-2',
    name: 'IGTF',
    rate: 3,
    type: 'TRANSACTION_TAX',
    country: 'VE',
    code: 'VE_IGTF_3',
    localCode: null,
    isActive: false,
  },
];

vi.mock('@/modules/localization/hooks/useTaxes', () => ({
  TAX_TYPES: ['VAT', 'TRANSACTION_TAX', 'CONSUMPTION_TAX', 'RETENTION', 'OTHER'],
  useTaxes: () => ({
    data: sampleTaxes,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  }),
  useCreateTax: () => ({ mutate: vi.fn(), mutateAsync: createMutateAsync, isPending: false }),
  useUpdateTax: () => ({ mutate: vi.fn(), mutateAsync: updateMutateAsync, isPending: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({
    data,
    columns,
  }: {
    data: Tax[];
    columns: Array<{ key: string; render?: (v: unknown, row: Tax) => unknown }>;
  }) => (
    <div data-testid="tax-grid">
      {data.map((row) => (
        <div key={row.id} data-testid={`tax-row-${row.id}`}>
          {columns.map((col) => (
            <span key={col.key}>
              {col.render
                ? col.render((row as unknown as Record<string, unknown>)[col.key], row)
                : String((row as unknown as Record<string, unknown>)[col.key] ?? '')}
            </span>
          ))}
        </div>
      ))}
    </div>
  ),
}));

describe('FiscalConfigView tax editing', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('populates the form when clicking edit on an existing tax and submits PATCH via useUpdateTax', async () => {
    updateMutateAsync.mockResolvedValueOnce({ ...sampleTaxes[0], name: 'IVA Reducido', rate: 8 });
    render(<FiscalConfigView />);

    fireEvent.click(screen.getByRole('button', { name: 'Editar IVA General' }));

    const nameInput = screen.getByLabelText('Nombre') as HTMLInputElement;
    const rateInput = screen.getByLabelText('Tasa %') as HTMLInputElement;
    const codeInput = screen.getByLabelText('Código') as HTMLInputElement;
    const localCodeInput = screen.getByLabelText('Código local') as HTMLInputElement;
    const activeCheckbox = screen.getByLabelText('Activo') as HTMLInputElement;

    expect(nameInput.value).toBe('IVA General');
    expect(rateInput.value).toBe('16');
    expect(codeInput.value).toBe('VE_IVA_16');
    expect(localCodeInput.value).toBe('G');
    expect(activeCheckbox.checked).toBe(true);

    fireEvent.change(nameInput, { target: { value: 'IVA Reducido' } });
    fireEvent.change(rateInput, { target: { value: '8' } });
    fireEvent.change(localCodeInput, { target: { value: '' } });
    fireEvent.click(activeCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(updateMutateAsync).toHaveBeenCalledWith({
        id: 'tax-1',
        name: 'IVA Reducido',
        rate: 8,
        type: 'VAT',
        country: 'VE',
        code: 'VE_IVA_16',
        localCode: null,
        isActive: false,
      }),
    );
    expect(createMutateAsync).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByLabelText('Nombre')).toBeNull());
    expect(screen.getByRole('button', { name: 'Crear impuesto' })).toBeTruthy();
  });

  it('allows cancelling an edit and returns to an empty create form', () => {
    render(<FiscalConfigView />);

    fireEvent.click(screen.getByRole('button', { name: 'Editar IGTF' }));
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('IGTF');
    expect((screen.getByLabelText('Activo') as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Nombre')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Crear impuesto' }));
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Crear' })).toBeTruthy();
  });
});
