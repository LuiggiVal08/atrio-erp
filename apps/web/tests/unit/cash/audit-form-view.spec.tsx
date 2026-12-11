import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditFormView } from '@/modules/cash/components/AuditFormView';

const mocks = vi.hoisted(() => ({
  audit: null as Record<string, unknown> | null,
  currencies: [] as string[],
  denominationOptions: {} as Record<string, number[]>,
  setClosingDenominations: vi.fn(),
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    locale: 'es',
    t: (key: string) => {
      const labels: Record<string, string> = {
        'cash.audit.title': 'Auditoría de Caja',
        'cash.audit.cash': 'Efectivo',
        'cash.audit.card': 'Tarjeta',
        'cash.audit.transfer': 'Transferencia',
        'cash.audit.expected': 'Esperado',
        'cash.audit.counted': 'Contado',
        'cash.audit.difference': 'Diferencia',
        'cash.audit.balanced': 'Cuadrado',
        'cash.audit.unbalanced': 'Descuadrado',
        'cash.audit.reject': 'Rechazar',
        'cash.audit.approve': 'Aprobar auditoría',
        'cash.session.breakdownDenominations': 'desglose de denominaciones',
        'cash.session.breakdownPhysicalBills': 'ingrese cantidad de billetes fisicos',
        'cash.session.denomination': 'Denominacion',
        'cash.session.quantityBills': 'Cantidad(Billetes)',
        'cash.session.subtotal': 'Subtotal',
        'cash.session.breakdownQuantity': 'Cantidad',
        'cash.session.reduceQuantity': 'Reducir',
        'cash.session.increaseQuantity': 'Aumentar',
        'cash.session.coinsAndFractions': 'Monedas y fracciones',
        'cash.session.confirmApply': 'Confirmar y aplicar',
        'common.cancel': 'Cancelar',
      };
      return labels[key] ?? key;
    },
  }),
}));

vi.mock('@/modules/cash/hooks/useCashCurrencyOptions', () => ({
  useCashCurrencyOptions: () => ({
    baseCurrency: 'VES',
    currencies: mocks.currencies,
    denominationOptions: mocks.denominationOptions,
  }),
}));

vi.mock('@/modules/cash/store/cash-audit-store', () => ({
  useCashAuditStore: () => ({
    audit: mocks.audit,
    setCounted: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    setClosingNote: vi.fn(),
    setClosingDenominations: mocks.setClosingDenominations,
  }),
}));

const makeAudit = () => ({
  id: 'audit-1',
  cashRegisterId: 'register-1',
  cashierId: 'user-1',
  openedAt: '2026-12-09T12:00:00.000Z',
  closedAt: null,
  status: 'draft',
  expectedCash: 0,
  expectedCard: 0,
  expectedTransfer: 0,
  countedCash: 0,
  countedCard: 0,
  countedTransfer: 0,
  expectedCashByCurrency: { VES: 0 },
  expectedDigitalByCurrency: {},
  countedCashByCurrency: { VES: 0 },
  difference: null,
  isBalanced: null,
  closingNote: '',
  closingDenominations: {
    VES: { '1': 2, '0.5': 1 },
    USD: { '1': 3 },
  },
});

const openDenominations = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Contar billetes' }));
  return screen.getByRole('dialog', { name: 'desglose de denominaciones' });
};

beforeEach(() => {
  mocks.audit = makeAudit();
  mocks.currencies = ['VES', 'USD'];
  mocks.denominationOptions = {
    VES: [1, 500, 0.5],
    USD: [1, 50],
  };
  mocks.setClosingDenominations.mockClear();
});

afterEach(cleanup);

describe('AuditFormView denomination breakdown drawer', () => {
  it('renders an ordered table with denomination details, quantity controls, subtotals and fractions', () => {
    render(<AuditFormView />);
    const dialog = openDenominations();

    expect(
      within(dialog).getByRole('heading', { name: 'desglose de denominaciones' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('ingrese cantidad de billetes fisicos')).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Denominacion' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Cantidad(Billetes)' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Subtotal' }).length,
    ).toBeGreaterThan(0);
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toBeInTheDocument();
    expect(within(dialog).getAllByText('Monedas y fracciones').length).toBeGreaterThan(0);

    const ves500 = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' }).closest('tr');
    expect(ves500).not.toBeNull();
    expect(within(ves500!).getByRole('cell', { name: /Bs\. 500,00 Bolívar/ })).toBeInTheDocument();
    expect(ves500!.querySelector('svg')).not.toBeNull();

    const ves1 = within(dialog).getAllByRole('spinbutton', { name: 'Cantidad 1' })[0].closest('tr');
    expect(ves1).not.toBeNull();
    expect(within(ves1!).getByRole('cell', { name: /Bs\. 1,00 Bolívar/ })).toBeInTheDocument();

    const usd1 = within(dialog).getAllByRole('spinbutton', { name: 'Cantidad 1' });
    expect(usd1.length).toBeGreaterThan(1);
    expect(screen.getAllByText(/US\$ 1\.00 Dólar/).length).toBeGreaterThan(0);
  });

  it('supports direct quantity, +/- adjustment and per-denomination subtotal', () => {
    render(<AuditFormView />);
    const dialog = openDenominations();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '2' } });
    expect(quantity).toHaveValue(2);
    const row = quantity.closest('tr')!;
    expect(within(row).getByRole('cell', { name: 'Bs. 1.000,00' })).toBeInTheDocument();

    fireEvent.click(within(row).getByRole('button', { name: 'Aumentar 500' }));
    expect(quantity).toHaveValue(3);
    expect(within(row).getByRole('cell', { name: 'Bs. 1.500,00' })).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Reducir 500' }));
    expect(quantity).toHaveValue(2);
    expect(within(row).getByRole('cell', { name: 'Bs. 1.000,00' })).toBeInTheDocument();
  });

  it('cancels without applying changes', () => {
    render(<AuditFormView />);
    let dialog = openDenominations();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(mocks.setClosingDenominations).not.toHaveBeenCalled();
    dialog = openDenominations();
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(0);
  });

  it('applies the draft without replacing other currencies', () => {
    render(<AuditFormView />);
    const dialog = openDenominations();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar y aplicar' }));

    expect(mocks.setClosingDenominations).toHaveBeenCalledTimes(1);
    const applied = mocks.setClosingDenominations.mock.calls[0][0] as Record<
      string,
      Record<string, number>
    >;
    expect(applied.VES['500']).toBe(2);
    expect(applied.USD).toEqual({ '1': 3 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('omits coins and fractions when the currency has no cents', () => {
    mocks.currencies = ['CLP'];
    mocks.denominationOptions = { CLP: [1000, 500] };
    mocks.audit = { ...makeAudit(), closingDenominations: {}, expectedCashByCurrency: { CLP: 0 } };
    render(<AuditFormView />);

    fireEvent.click(screen.getByRole('button', { name: 'Contar billetes' }));
    const dialog = screen.getByRole('dialog', { name: 'desglose de denominaciones' });
    const clpSection = within(dialog).getByText('CLP$ Peso chileno').closest('section');
    expect(clpSection).not.toBeNull();
    expect(within(clpSection!).queryByText('Monedas y fracciones')).not.toBeInTheDocument();
  });
});
