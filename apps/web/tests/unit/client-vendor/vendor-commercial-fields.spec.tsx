import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VendorListView } from '@/modules/client-vendor/views/VendorListView';

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('@/modules/client-vendor/hooks/useCreateVendor', () => ({
  useCreateVendor: () => ({ mutateAsync, isPending: false }),
}));
vi.mock('@/shared/hooks/useClients', () => ({ useClients: () => ({ data: [] }) }));
vi.mock('@/shared/hooks/useVendors', () => ({
  useVendors: () => ({ data: [], isPending: false, isFetching: false }),
  useVendorsPage: () => ({
    data: { data: [], total: 0 },
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/shared/hooks/useCategories', () => ({ useCategories: () => ({ data: [] }) }));
vi.mock('@/modules/inventory/hooks/useBrands', () => ({
  useBrands: () => ({ data: [{ id: 'brand-1', name: 'Truper' }] }),
}));
vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));
vi.mock('@/shared/ui/DocumentInput', () => ({
  DocumentInput: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input
      aria-label="Documento"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
vi.mock('@/shared/ui/PhoneInput', () => ({ PhoneInput: () => null }));
vi.mock('@/shared/ui/AddressInput', () => ({ AddressInput: () => null }));
vi.mock('@/shared/ui/MultiSelect', () => ({
  MultiSelect: ({
    options,
    value,
    onChange,
    ariaLabel,
  }: {
    options: Array<{ id: string; label: string }>;
    value: string[];
    onChange: (value: string[]) => void;
    ariaLabel: string;
  }) => (
    <select
      aria-label={`${ariaLabel}-selector`}
      multiple
      value={value}
      onChange={(event) =>
        onChange(Array.from(event.target.selectedOptions).map((option) => option.value))
      }
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VendorListView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('vendor commercial fields', () => {
  it('places the trade name with company data and sends brands and default currency', async () => {
    mutateAsync.mockResolvedValueOnce({});
    renderView();

    fireEvent.click(screen.getByRole('button', { name: /registrar proveedor/i }));
    const companySection = screen.getByRole('heading', { name: 'Datos de la empresa' })
      .parentElement?.parentElement;
    expect(companySection?.textContent).toContain('Nombre comercial');
    expect(companySection?.textContent?.indexOf('Nombre comercial')).toBeLessThan(
      companySection?.textContent?.indexOf('RIF / NIT') ?? Number.MAX_SAFE_INTEGER,
    );
    expect(screen.getByText('Marcas que distribuye')).toBeTruthy();
    expect(screen.getByLabelText('Moneda por defecto')).toBeTruthy();
    expect(screen.getByLabelText('Régimen fiscal')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Razón Social/), {
      target: { value: 'Suministros Ana' },
    });
    fireEvent.change(screen.getAllByLabelText('Documento')[0], { target: { value: 'J123' } });
    fireEvent.change(screen.getByLabelText('Nombre comercial'), {
      target: { value: 'Suministros Ana C.A.' },
    });
    fireEvent.change(screen.getByLabelText('Marcas que distribuye-selector'), {
      target: { value: 'brand-1' },
    });
    fireEvent.change(screen.getByLabelText('Moneda por defecto'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Régimen fiscal'), { target: { value: 'SPECIAL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        legalName: 'Suministros Ana',
        commercialName: 'Suministros Ana C.A.',
        brandIds: ['brand-1'],
        defaultCurrency: 'USD',
        taxRegime: 'SPECIAL',
      }),
    );
  });
});
