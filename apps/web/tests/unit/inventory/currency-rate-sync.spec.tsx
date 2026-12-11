import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CurrencyRateListView } from '@/modules/localization/views/CurrencyRateListView';

const { mutate, previewMutate, rateRows } = vi.hoisted(() => ({
  mutate: vi.fn(),
  previewMutate: vi.fn(),
  rateRows: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/modules/localization/hooks/useCurrencyRates', () => ({
  useCurrencyRates: () => ({
    data: rateRows,
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
  useCreateCurrencyRate: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSyncCurrencyRate: () => ({
    mutate,
    isPending: false,
    isSuccess: false,
    isError: false,
    data: undefined,
  }),
  usePreviewCurrencyRate: () => ({ mutateAsync: previewMutate, isPending: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({
    columns,
    data,
  }: {
    columns: Array<{
      key: string;
      render?: (value: unknown, row: Record<string, unknown>) => ReactNode;
    }>;
    data: Array<Record<string, unknown>>;
  }) => (
    <div>
      {data.map((row, rowIndex) => (
        <div key={rowIndex} data-testid="rate-row" data-rate-id={String(row.id)}>
          {columns.map((column) => (
            <span key={column.key}>
              {column.render ? column.render(row[column.key], row) : String(row[column.key] ?? '')}
            </span>
          ))}
        </div>
      ))}
    </div>
  ),
}));

vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({
    data: { settings: { foreignCurrency: 'USD', exchangeRateProviders: 'automatic' } },
  }),
  useUpdateTenant: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  useTenantCurrencies: () => ({
    data: [
      { id: '1', tenantId: 't', currency: 'USD', isBase: false, isEnabled: true, displayOrder: 1 },
      { id: '2', tenantId: 't', currency: 'VES', isBase: true, isEnabled: true, displayOrder: 0 },
    ],
  }),
}));

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CurrencyRateListView />
    </QueryClientProvider>,
  );
}

describe('CurrencyRateListView sync', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    rateRows.splice(0, rateRows.length);
  });

  it('shows the exact quote before saving and hides unsupported custom providers', async () => {
    previewMutate.mockResolvedValue({
      provider: 'frankfurter',
      providerName: 'Frankfurter',
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 36.5,
      date: '2026-11-24T00:00:00.000Z',
      ageDays: 0,
      maxAgeDays: 7,
      attempts: ['frankfurter: Frankfurter no ofrece USD/VES'],
    });
    renderView();

    expect(screen.queryByText('Proveedores personalizados')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar tasa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Consultar proveedores' }));

    expect(await screen.findByText('Frankfurter')).toBeTruthy();
    expect(screen.getByText('1 USD = 36,5 VES')).toBeTruthy();
    expect(screen.getByText(/Fecha de la cotización/)).toBeTruthy();
    expect(screen.getByText(/Se usó un proveedor de respaldo/)).toBeTruthy();
    expect(screen.getByText(/frankfurter: Frankfurter no ofrece USD\/VES/)).toBeTruthy();
    expect(screen.queryByText(/common\.saved/)).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
    expect(previewMutate).toHaveBeenCalledWith({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      providerIds: undefined,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar tasa sincronizada' }));
    expect(mutate).toHaveBeenCalledWith({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      providerIds: undefined,
    });
  });

  it('renders the rate input with the shared 0.000001 step', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar tasa' }));
    const rateInput = screen.getByLabelText('Tasa') as HTMLInputElement;
    expect(rateInput.type).toBe('number');
    expect(rateInput.step).toBe('0.000001');
  });

  it('formats dates in the rate history list using the active locale', () => {
    const date = '2026-11-24T00:00:00.000Z';
    rateRows.push({
      id: 'eur-ves-2026-11-24',
      fromCurrency: 'EUR',
      toCurrency: 'VES',
      rate: 400,
      date,
      source: 'manual',
      provider: null,
    });

    renderView();

    const formattedDate = new Intl.DateTimeFormat('es', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date(date));
    expect(screen.getByText(formattedDate)).toBeTruthy();
    expect(screen.queryByText(date)).toBeNull();
  });

  it('filters history rows by a currency appearing on either side of the pair', () => {
    rateRows.push(
      {
        id: 'usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 350,
        date: '2026-11-24T00:00:00.000Z',
        source: 'manual',
        provider: null,
      },
      {
        id: 'eur-ves',
        fromCurrency: 'EUR',
        toCurrency: 'VES',
        rate: 400,
        date: '2026-11-23T00:00:00.000Z',
        source: 'manual',
        provider: null,
      },
      {
        id: 'ves-usd',
        fromCurrency: 'VES',
        toCurrency: 'USD',
        rate: 0.003,
        date: '2026-11-22T00:00:00.000Z',
        source: 'manual',
        provider: null,
      },
    );

    renderView();
    fireEvent.change(screen.getByLabelText('Filtrar por moneda'), { target: { value: 'USD' } });

    expect(
      screen.getAllByTestId('rate-row').map((row) => row.getAttribute('data-rate-id')),
    ).toEqual(['usd-ves', 'ves-usd']);
    expect(screen.getByRole('option', { name: /EUR/ })).toBeTruthy();
  });
});
