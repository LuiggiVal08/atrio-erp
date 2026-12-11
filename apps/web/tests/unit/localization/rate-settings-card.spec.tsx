import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RateSettingsCard } from '@/modules/localization/views/RateSettingsCard';

vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({
    data: {
      settings: {
        foreignCurrency: 'USD',
        exchangeRateProviders: 'frankfurter',
        exchangeRateProviderConfig: { providers: [] },
      },
    },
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

describe('RateSettingsCard', () => {
  it('owns the currency and rate settings previously shown in financial settings', () => {
    render(<RateSettingsCard />);

    expect(screen.queryByLabelText('Moneda extranjera por defecto')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Configurar proveedores' }));

    expect(screen.getByLabelText('Moneda extranjera por defecto')).toBeTruthy();
    expect(screen.queryByLabelText('Fuente de tasa de cambio')).toBeNull();
    expect(screen.getByLabelText('Orden de proveedores externos')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'APIs personalizadas' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agregar API' })).toBeTruthy();
    expect(screen.getByText('No hay proveedores personalizados configurados.')).toBeTruthy();
  });
});
