import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TotalsPanel } from '@/modules/pos/panels/TotalsPanel';

const mocks = vi.hoisted(() => ({
  currency: 'USD',
  baseCurrency: 'VES',
  cart: [{ id: 'line-1' }],
  totals: {
    subtotal: 0.02,
    taxTotal: 0,
    total: 0.02,
    baseSubtotal: 17,
    baseTaxTotal: 2.72,
    baseTotal: 19.72,
  },
}));

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  usePricingCurrency: () => ({
    data: { currency: mocks.currency, baseCurrency: mocks.baseCurrency },
  }),
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({
  useBaseCurrency: () => mocks.baseCurrency,
}));

vi.mock('@/modules/pos/store/pos-store', () => ({
  ivaLabel: () => 'IVA 16%',
  usePosStore: (selector: (state: { cart: unknown[] }) => unknown) =>
    selector({ cart: mocks.cart }),
  usePosTotals: () => mocks.totals,
}));

afterEach(() => cleanup());

describe('TotalsPanel', () => {
  it('shows base equivalents for subtotal, tax and total when the POS uses a reference currency', () => {
    mocks.currency = 'USD';
    mocks.baseCurrency = 'VES';

    render(<TotalsPanel />);

    expect(screen.getAllByText('US$ 0.02')).toHaveLength(2);
    expect(screen.getByText('≈ Bs. 17,00')).toBeTruthy();
    expect(screen.getByText('≈ Bs. 2,72')).toBeTruthy();
    expect(screen.getByText('≈ Bs. 19,72')).toBeTruthy();
  });

  it('omits base equivalents when the POS uses the base currency', () => {
    mocks.currency = 'VES';
    mocks.baseCurrency = 'VES';

    render(<TotalsPanel />);

    expect(screen.queryByText(/≈/)).toBeNull();
  });
});
