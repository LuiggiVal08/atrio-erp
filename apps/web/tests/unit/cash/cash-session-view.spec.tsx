import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CashSessionView } from '@/modules/cash/views/CashSessionView';

const mocks = vi.hoisted(() => ({
  summary: null as Record<string, unknown> | null,
  denominations: [] as Array<{
    id: string;
    currency: string;
    denomValue: number;
    isActive: boolean;
  }>,
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    locale: 'es',
    t: (key: string) => {
      const labels: Record<string, string> = {
        'cash.session.breakdown': 'Desglose',
        'cash.session.breakdownDenominations': 'desglose de denominaciones',
        'cash.session.breakdownPhysicalBills': 'ingrese cantidad de billetes fisicos',
        'cash.session.denomination': 'Denominacion',
        'cash.session.quantityBills': 'Cantidad(Billetes)',
        'cash.session.breakdownQuantity': 'Cantidad',
        'cash.session.subtotal': 'Subtotal',
        'cash.session.reduceQuantity': 'Reducir',
        'cash.session.increaseQuantity': 'Aumentar',
        'cash.session.coinsAndFractions': 'Monedas y fracciones',
        'cash.session.totalCounted': 'Total Contado',
        'cash.session.confirmApply': 'Confirmar y aplicar',
        'common.cancel': 'Cancelar',
      };
      return labels[key] ?? key;
    },
  }),
}));

vi.mock('@/modules/cash/hooks/useCashSession', () => ({
  useCashSessionSummary: () => ({ data: mocks.summary, isPending: false, isError: false }),
  useCashDenominations: () => ({ data: mocks.denominations }),
  useSubmitCashCounts: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCloseCashSession: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useGenerateXReport: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/modules/cash/components/CashSessionReportsModal', () => ({
  CashSessionReportsModal: () => null,
}));

const makeSummary = (currency = 'VES') => ({
  id: 'session-1',
  status: 'OPEN',
  cashRegisterId: 'register-1',
  register: { id: 'register-1', name: 'Caja principal', code: 'C1', branch: { name: 'Central' } },
  userId: 'user-1',
  user: { id: 'user-1', name: 'Cajera', email: 'cashier@example.com' },
  openedAt: '2026-12-09T12:00:00.000Z',
  closedAt: null,
  openingBalance: 0,
  openingByCurrency: { [currency]: 0 },
  movementsNetByCurrency: { [currency]: 0 },
  blindClose: false,
  countsSubmittedAt: null,
  hasDiscrepancy: false,
  requiresApproval: false,
  justificationNote: null,
  closingNote: null,
  counts:
    currency === 'VES'
      ? [
          {
            id: 'count-1',
            currency,
            denomValue: 1,
            quantity: 2,
            subtotal: 2,
            countType: 'CLOSING',
          },
          {
            id: 'count-2',
            currency,
            denomValue: 0.5,
            quantity: 1,
            subtotal: 0.5,
            countType: 'CLOSING',
          },
        ]
      : [],
  cashByCurrency: {
    expected: { [currency]: 0 },
    counted: { [currency]: 0 },
    difference: { [currency]: 0 },
  },
  digital: [],
});

const renderView = () =>
  render(
    <MemoryRouter initialEntries={['/cash/sessions/session-1']}>
      <Routes>
        <Route path="/cash/sessions/:sessionId" element={<CashSessionView />} />
      </Routes>
    </MemoryRouter>,
  );

const openVesBreakdown = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Desglose VES' }));
  return screen.getByRole('dialog', {
    name: /desglose de denominaciones - Bs\. Bolívar/,
  });
};

beforeEach(() => {
  mocks.summary = makeSummary();
  mocks.denominations = [
    { id: 'ves-500', currency: 'VES', denomValue: 500, isActive: true },
    { id: 'ves-1', currency: 'VES', denomValue: 1, isActive: true },
    { id: 'ves-05', currency: 'VES', denomValue: 0.5, isActive: true },
  ];
});

afterEach(cleanup);

describe('CashSessionView denomination breakdown drawer', () => {
  it('renders denominations, quantity controls, subtotals, coins/fractions, total and actions', () => {
    renderView();
    const dialog = openVesBreakdown();

    const heading = within(dialog).getByRole('heading', {
      name: /desglose de denominaciones - Bs\. Bolívar/,
    });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveClass('text-left', 'justify-start');
    expect(
      within(dialog).getByText('Caja principal - ingrese cantidad de billetes fisicos'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Denominacion' })).toBeInTheDocument();
    expect(
      within(dialog).getByRole('columnheader', { name: 'Cantidad(Billetes)' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Subtotal' })).toBeInTheDocument();
    const denominationRow = within(dialog)
      .getByRole('spinbutton', { name: 'Cantidad 500' })
      .closest('tr');
    expect(denominationRow).not.toBeNull();
    expect(
      within(denominationRow!).getByRole('cell', { name: /Bs\. 500,00 Bolívar/ }),
    ).toBeInTheDocument();
    expect(denominationRow!.querySelector('svg')).not.toBeNull();
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(0);
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 1' })).toHaveValue(2);
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 0,5' })).toHaveValue(1);
    expect(within(dialog).getByRole('button', { name: 'Reducir 500' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Aumentar 500' })).toBeInTheDocument();
    expect(within(dialog).getByText('Monedas y fracciones')).toBeInTheDocument();
    expect(within(dialog).getByText('Total Contado VES:')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Confirmar y aplicar/ })).toHaveTextContent(
      'Confirmar y aplicar (Bs. 2,50)',
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Aumentar 500' }));

    expect(within(dialog).getByRole('button', { name: /Confirmar y aplicar/ })).toHaveTextContent(
      'Confirmar y aplicar (Bs. 502,50)',
    );
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(1);
  });

  it('supports direct quantity, reduction, confirmation and replacement only for the active currency', () => {
    renderView();
    const dialog = openVesBreakdown();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aumentar 500' }));
    expect(quantity).toHaveValue(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reducir 500' }));
    expect(quantity).toHaveValue(2);

    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar y aplicar/ }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const vesRow = screen.getByRole('cell', { name: 'VES' }).closest('tr');
    expect(vesRow).not.toBeNull();
    expect(within(vesRow!).getByText('Bs. 1.002,50')).toBeInTheDocument();
  });

  it('discards draft changes on cancel', () => {
    renderView();
    let dialog = openVesBreakdown();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '4' } });
    expect(within(dialog).getByRole('button', { name: /Confirmar y aplicar/ })).toHaveTextContent(
      'Confirmar y aplicar (Bs. 2.002,50)',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    dialog = openVesBreakdown();
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(0);
    expect(within(dialog).getByRole('button', { name: /Confirmar y aplicar/ })).toHaveTextContent(
      'Confirmar y aplicar (Bs. 2,50)',
    );
  });

  it('omits coins and fractions for currencies without cents', () => {
    mocks.summary = makeSummary('CLP');
    mocks.denominations = [{ id: 'clp-100', currency: 'CLP', denomValue: 100, isActive: true }];
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Desglose CLP' }));
    const dialog = screen.getByRole('dialog', {
      name: /desglose de denominaciones - CLP\$ Peso chileno/,
    });

    expect(within(dialog).queryByText('Monedas y fracciones')).not.toBeInTheDocument();
  });
});
