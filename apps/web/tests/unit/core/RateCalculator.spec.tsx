import { cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateCalculator } from '@/core/components/RateCalculator';

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  useTenantCurrencies: () => ({ data: [] }),
}));

const rates = [
  {
    id: '1',
    fromCurrency: 'USD',
    toCurrency: 'VES',
    rate: 936.96,
    date: '2026-12-09',
    source: 'manual',
    provider: null,
  },
  {
    id: '2',
    fromCurrency: 'USD',
    toCurrency: 'COP',
    rate: 4100,
    date: '2026-12-09',
    source: 'manual',
    provider: null,
  },
];

// Mock Date so 'Vigente hoy' matches the rate date (2026-12-09)
const fixedDate = new Date('2026-12-09T12:00:00Z');
const realDate = Date;
(global as any).Date = class extends realDate {
  constructor(...args: any[]) {
    if (args.length === 0) {
      super('2026-12-09T12:00:00Z');
      return;
    }
    super(...(args as ConstructorParameters<DateConstructor>));
  }
} as any;
vi.spyOn(Date, 'now').mockReturnValue(fixedDate.getTime());

function renderCalculator(overrides: Partial<React.ComponentProps<typeof RateCalculator>> = {}) {
  const onClose = vi.fn();
  render(
    <RateCalculator
      rates={rates}
      baseCurrency="VES"
      foreignCurrency="USD"
      activeCurrencies={['USD', 'VES', 'COP', 'EUR']}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onClose };
}

describe('RateCalculator', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('converts bidirectionally with source/destination selectors and registered rates', async () => {
    const user = userEvent.setup();
    renderCalculator();

    expect(screen.getByRole('dialog', { name: 'Calculadora de Tasas' })).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: 'Monto origen' })).toHaveValue(10);
    expect(screen.getByRole('combobox', { name: 'Moneda origen' })).toHaveValue('USD');
    expect(screen.getByRole('combobox', { name: 'Moneda destino' })).toHaveValue('VES');
    expect(screen.getByText('$ 10,00')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('9.369,60');
    expect(screen.getByText('10,00 USD = Bs. 9.369,60')).toBeTruthy();
    expect(screen.getByText(/Tasa del sistema: 936,96/)).toBeTruthy();
    expect(screen.getByText(/Vigente hoy/)).toBeTruthy();

    for (const code of ['USD', 'VES', 'COP', 'EUR']) {
      expect(screen.getAllByText(new RegExp(code)).length).toBeGreaterThan(0);
    }

    await user.click(screen.getByRole('button', { name: 'Intercambiar monedas' }));
    expect(screen.getByRole('combobox', { name: 'Moneda origen' })).toHaveValue('VES');
    expect(screen.getByRole('combobox', { name: 'Moneda destino' })).toHaveValue('USD');
    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('0.01');
  });

  it('supports quick amounts, active-currency selection, copy, and close', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { onClose } = renderCalculator();

    await user.click(screen.getByRole('button', { name: 'US$ 5' }));
    expect(screen.getByRole('spinbutton', { name: 'Monto origen' })).toHaveValue(5);
    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('4.684,80');

    await user.click(screen.getByRole('button', { name: 'US$ 10' }));
    await user.click(screen.getByRole('button', { name: 'US$ 20' }));
    expect(screen.getByRole('spinbutton', { name: 'Monto origen' })).toHaveValue(20);
    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('18.739,20');

    await user.click(screen.getByRole('button', { name: 'US$ 50' }));
    expect(screen.getByRole('spinbutton', { name: 'Monto origen' })).toHaveValue(50);
    await user.click(screen.getByRole('button', { name: 'US$ 100' }));
    expect(screen.getByRole('spinbutton', { name: 'Monto origen' })).toHaveValue(100);

    await user.click(screen.getByRole('button', { name: 'US$ 10' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Moneda destino' }), 'COP');
    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('41.000,00');
    await user.click(screen.getByRole('button', { name: 'US$ 10' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Moneda destino' }), 'VES');
    await user.click(screen.getByRole('button', { name: 'Copiar monto' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('9.369,60'));
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cerrar calculadora' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('uses the selected source currency symbol in quick-amount buttons', async () => {
    const user = userEvent.setup();
    renderCalculator();
    const sourceCurrency = screen.getByRole('combobox', { name: 'Moneda origen' });

    await user.selectOptions(sourceCurrency, 'COP');
    expect(screen.getByRole('button', { name: 'COL$ 5' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '$5' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'US$ 5' })).toBeNull();

    await user.selectOptions(sourceCurrency, 'EUR');
    expect(screen.getByRole('button', { name: '€ 5' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'COL$ 5' })).toBeNull();
  });

  it('shows an explicit missing-rate state and disables copying', () => {
    renderCalculator({ rates: [], activeCurrencies: ['USD', 'VES'] });

    expect(screen.getByRole('textbox', { name: 'Monto convertido' })).toHaveValue('');
    expect(screen.getAllByText(/Sin tasa .* registrada/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Copiar monto' })).toBeDisabled();
  });
});
