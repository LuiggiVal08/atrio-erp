import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CashAuditView } from '@/modules/cash/views/CashAuditView';

const movement = (id: string, paymentMethod: string, description: string) => ({
  id,
  type: 'in' as const,
  amount: 10,
  currency: 'VES',
  exchangeRate: 1,
  baseAmount: 10,
  paymentMethod,
  description,
  createdAt: '2026-12-09T12:00:00.000Z',
});

const registerDetail = {
  register: {
    id: 'register-1',
    name: 'Caja',
    location: '',
    currency: 'VES',
    balance: 0,
    isActive: true,
  },
  session: null,
  previousClosing: null,
  totals: {
    openingBalance: 0,
    cashPayments: 0,
    cashOut: 0,
    expectedCash: 0,
    expectedCashBase: 0,
    expectedCashByCurrency: {},
    ratesToBase: {},
    unpricedCurrencies: [],
    digitalBase: 0,
    currentBalance: 0,
    payments: [],
    digitalByCurrency: [],
    cashByCurrency: [],
    cashPaymentsByCurrency: [],
    cashOutByCurrency: [],
    destinationBreakdown: [],
  },
  movements: [
    movement('cash-1', 'cash', 'Venta en efectivo'),
    movement('digital-1', 'card', 'Pago digital'),
  ],
};

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));
vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));
vi.mock('@/shared/lib/api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/core/auth/store', () => ({
  useAuthStore: (selector: (state: { user: { id: string } }) => unknown) =>
    selector({ user: { id: 'user-1' } }),
}));
vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({ data: [{ id: 'register-1', name: 'Caja' }] }),
}));
vi.mock('@/modules/cash/hooks/useCashRegisterDetail', () => ({
  useCashRegisterDetail: () => ({ data: registerDetail, isLoading: false }),
}));
vi.mock('@/modules/sales/hooks/usePosSessions', () => ({
  usePosSessions: () => ({
    data: [{ id: 'session-1', status: 'open', cashRegisterId: 'register-1', userId: 'user-1' }],
  }),
}));
vi.mock('@/modules/cash/hooks/useCashMovements', () => ({
  useCreateCashMovement: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/cash/hooks/useCashCurrencyOptions', () => ({
  useCashCurrencyOptions: () => ({
    currencies: ['VES', 'USD'],
    denominationOptions: {},
    baseCurrency: 'VES',
  }),
}));
vi.mock('@/modules/localization/hooks/useCurrencyRates', () => ({
  useCurrencyRates: () => ({ data: [] }),
}));
vi.mock('@/modules/cash/components/AuditStartDrawer', () => ({ AuditStartDrawer: () => null }));
vi.mock('@/modules/cash/components/CashSessionReportsModal', () => ({
  CashSessionReportsModal: () => null,
}));

afterEach(cleanup);

describe('CashAuditView movement groups', () => {
  it('keeps summary switch and movement filters independent', () => {
    render(
      <MemoryRouter>
        <CashAuditView />
      </MemoryRouter>,
    );

    const summarySection = screen
      .getByRole('heading', { name: 'Resumen por moneda (Estado del turno)' })
      .closest('section');
    const movementsSection = screen
      .getByRole('heading', { name: 'Movimientos del turno' })
      .closest('section');
    expect(summarySection).not.toBeNull();
    expect(movementsSection).not.toBeNull();

    const summaryGroup = within(summarySection!).getByRole('group', {
      name: 'Tipo de movimientos',
    });
    expect(
      within(summaryGroup)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Efectivo', 'Digital']);
    expect(within(summaryGroup).getByRole('button', { name: 'Efectivo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(summaryGroup).getByRole('button', { name: 'Digital' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(
      within(summarySection!).getByText('Conteo y arqueo pendiente para este turno'),
    ).toBeInTheDocument();
    expect(
      within(summarySection!).getByRole('button', { name: 'Ir a conteo y cierre →' }),
    ).toBeInTheDocument();

    const movementFilter = within(movementsSection!).getByRole('group', {
      name: 'Filtrar movimientos',
    });
    expect(
      within(movementFilter)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Todos', 'Efectivo', 'Digitales']);
    expect(within(movementFilter).getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(movementsSection!).getByText('Venta en efectivo')).toBeInTheDocument();
    expect(within(movementsSection!).getByText('Pago digital')).toBeInTheDocument();

    fireEvent.click(within(summaryGroup).getByRole('button', { name: 'Digital' }));

    expect(within(summaryGroup).getByRole('button', { name: 'Efectivo' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(within(summaryGroup).getByRole('button', { name: 'Digital' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(movementFilter).getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(movementsSection!).getByText('Venta en efectivo')).toBeInTheDocument();
    expect(within(movementsSection!).getByText('Pago digital')).toBeInTheDocument();

    fireEvent.click(within(movementFilter).getByRole('button', { name: 'Efectivo' }));

    expect(within(movementsSection!).getByText('Venta en efectivo')).toBeInTheDocument();
    expect(within(movementsSection!).queryByText('Pago digital')).not.toBeInTheDocument();
    expect(within(summaryGroup).getByRole('button', { name: 'Digital' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(within(movementFilter).getByRole('button', { name: 'Digitales' }));

    expect(within(movementsSection!).queryByText('Venta en efectivo')).not.toBeInTheDocument();
    expect(within(movementsSection!).getByText('Pago digital')).toBeInTheDocument();
    expect(within(summaryGroup).getByRole('button', { name: 'Digital' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(within(movementFilter).getByRole('button', { name: 'Todos' }));

    expect(within(movementsSection!).getByText('Venta en efectivo')).toBeInTheDocument();
    expect(within(movementsSection!).getByText('Pago digital')).toBeInTheDocument();
  });

  it('opens Registrar movimiento de caja in a drawer', () => {
    render(
      <MemoryRouter>
        <CashAuditView />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Registrar movimiento' }));
    const dialog = screen.getByRole('dialog', { name: 'Registrar movimiento de caja' });

    expect(within(dialog).getByRole('combobox', { name: 'Tipo' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Monto/)).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Moneda' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Concepto y justificante/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Registrar movimiento' }),
    ).toBeInTheDocument();
  });
});
