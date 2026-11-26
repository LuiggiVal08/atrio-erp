import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CurrencyRateListView } from '@/modules/localization/views/CurrencyRateListView';

const { mutate, previewMutate } = vi.hoisted(() => ({ mutate: vi.fn(), previewMutate: vi.fn() }));

vi.mock('@/modules/localization/hooks/useCurrencyRates', () => ({
  useCurrencyRates: () => ({ data: [], isLoading: false, refetch: vi.fn(), isFetching: false }),
  useCreateCurrencyRate: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSyncCurrencyRate: () => ({ mutate, isPending: false, isSuccess: false, isError: false, data: undefined }),
  usePreviewCurrencyRate: () => ({ mutateAsync: previewMutate, isPending: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));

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

    const rateInput = screen.getByLabelText('Tasa') as HTMLInputElement;
    expect(rateInput.type).toBe('number');
    expect(rateInput.step).toBe('0.000001');
  });
});
