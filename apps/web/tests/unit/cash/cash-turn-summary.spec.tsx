import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CashTurnSummary } from '@/modules/cash/components/CashTurnSummary';
import type { CashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));
vi.mock('@/core/tenant/store', () => ({ useTenantStore: () => null }));
vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({ data: { baseCurrency: 'VES' } }),
}));
vi.mock('@/modules/cash/store/cash-audit-store', () => ({ useCashAuditStore: () => ({ audit: null }) }));

afterEach(() => cleanup());

const detail: CashRegisterDetail = {
  register: { id: 'reg-1', name: 'Caja 1', location: 'Sede', currency: 'VES', balance: 500, isActive: true },
  session: null,
  previousClosing: null,
  totals: {
    openingBalance: 100,
    cashPayments: 4350,
    cashOut: 0,
    expectedCash: 136300,
    expectedCashBase: 136300,
    expectedCashByCurrency: { VES: 3800, EUR: 50, USD: 600 },
    ratesToBase: { VES: 1, EUR: 250, USD: 200 },
    unpricedCurrencies: [],
    digitalBase: 1000,
    currentBalance: 500,
    payments: [],
    digitalByCurrency: [{ currency: 'VES', amount: 1000, baseAmount: 1000 }],
    cashByCurrency: [],
    cashPaymentsByCurrency: [],
    cashOutByCurrency: [],
    destinationBreakdown: [],
  },
  movements: [],
};

describe('CashTurnSummary', () => {
  it('shows expected cash per currency converted to base with its rate', () => {
    render(<CashTurnSummary detail={detail} />);

    expect(screen.getByText(/136\.300,00/)).toBeInTheDocument();
    expect(screen.getAllByText(/1\.000,00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Euro/)).toBeInTheDocument();
    expect(screen.getByText('250')).toBeInTheDocument();
    expect(screen.getByText('200')).toBeInTheDocument();
  });

  it('warns when a currency has no registered exchange rate', () => {
    render(
      <CashTurnSummary
        detail={{ ...detail, totals: { ...detail.totals, unpricedCurrencies: ['USD'] } }}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('USD');
  });

  it('does not crash when a cached detail lacks unpricedCurrencies', () => {
    const { unpricedCurrencies: _ignored, ...legacyTotals } = detail.totals;

    render(
      <CashTurnSummary
        detail={{ ...detail, totals: legacyTotals as CashRegisterDetail['totals'] }}
      />,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains that the accumulated balance is not the physical cash of the shift', () => {
    render(<CashTurnSummary detail={detail} />);

    expect(screen.getByTitle('cash.audit.accumulatedBalanceHint')).toBeInTheDocument();
  });
});
