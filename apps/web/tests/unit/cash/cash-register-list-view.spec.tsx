import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CashRegisterListView } from '@/modules/cash/views/CashRegisterListView';

const mocks = vi.hoisted(() => ({
  currencies: [] as string[],
  denominationOptions: {} as Record<string, number[]>,
  registers: [] as Array<Record<string, unknown>>,
  previousClosingDenominations: {} as Record<string, Record<string, number>>,
  session: null as { id: string; status: string } | null,
  openSession: vi.fn(),
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    locale: 'es',
    t: (key: string) => {
      const labels: Record<string, string> = {
        'cash.registers': 'Cajas',
        'cash.registersSubtitle': 'Puntos de cobro y turnos de caja',
        'cash.openSession': 'Abrir turno',
        'cash.manualMovement': 'Movimiento manual',
        'cash.closeAndCount': 'Cerrar / Arquear',
        'cash.session.denomination': 'Denominacion',
        'cash.session.quantityBills': 'Cantidad(Billetes)',
        'cash.session.subtotal': 'Subtotal',
        'cash.session.breakdownQuantity': 'Cantidad',
        'cash.session.reduceQuantity': 'Reducir',
        'cash.session.increaseQuantity': 'Aumentar',
        'cash.session.coinsAndFractions': 'Monedas y fracciones',
        'common.save': 'Guardar',
        'common.saveUnconfirmed': 'No se pudo confirmar',
      };
      return labels[key] ?? key;
    },
  }),
}));

vi.mock('@tanstack/react-form', () => ({
  useForm: () => ({
    reset: vi.fn(),
    setFieldValue: vi.fn(),
    store: {},
    Subscribe: () => null,
  }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueries: () => [
    {
      data: {
        session: mocks.session,
        previousClosing: {
          closedAt: '2026-12-08T12:00:00.000Z',
          closingDenominations: mocks.previousClosingDenominations,
        },
      },
    },
  ],
}));

vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({
    data: mocks.registers,
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/modules/cash/hooks/useCreateCashRegister', () => ({
  useCreateCashRegister: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/cash/hooks/useUpdateCashRegister', () => ({
  useUpdateCashRegister: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/cash/hooks/useCashSession', () => ({
  useOpenCashSession: () => ({ mutateAsync: mocks.openSession, isPending: false }),
  useManualCashMovement: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/cash/hooks/useCashCurrencyOptions', () => ({
  useCashCurrencyOptions: () => ({
    baseCurrency: 'VES',
    currencies: mocks.currencies,
    denominationOptions: mocks.denominationOptions,
  }),
}));
vi.mock('@/modules/inventory/hooks/useBranches', () => ({ useBranches: () => ({ data: [] }) }));
vi.mock('@/modules/cash/hooks/useCashRegisterDetail', () => ({
  useCashRegisterDetail: () => ({ data: null }),
}));
vi.mock('@/shared/hooks/usePagination', () => ({
  usePagination: (rows: unknown[]) => ({
    pageItems: rows,
    page: 1,
    totalPages: 1,
    totalItems: rows.length,
    pageSize: 50,
    setPage: vi.fn(),
    setPageSize: vi.fn(),
  }),
}));
vi.mock('@/shared/hooks/useTableSort', () => ({ compareSortValues: () => 0 }));
vi.mock('@/shared/lib/api/client', () => ({ default: { get: vi.fn() } }));
vi.mock('@/core/services/toast-service', () => ({
  toastService: { error: vi.fn(), success: vi.fn() },
}));
vi.mock('@/shared/form', () => ({
  applyServerErrors: vi.fn(() => ({})),
  resolveServerErrorMessage: vi.fn(() => ''),
  clearServerErrors: vi.fn(),
  FormInput: ({ label }: { label: string }) => <label>{label}</label>,
  FormSelect: ({ label }: { label: string }) => <label>{label}</label>,
}));
vi.mock('@/core/components/ListPage', () => ({
  ListPage: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/core/components/ListPagination', () => ({ ListPagination: () => null }));
vi.mock('@/core/components/Modal', () => ({ Modal: () => null }));
vi.mock('@/core/components/Drawer', () => ({
  Drawer: ({
    open,
    title,
    children,
    footer,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    footer?: ReactNode;
  }) =>
    open ? (
      <section role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {footer}
      </section>
    ) : null,
}));
vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({
    data,
    columns,
  }: {
    data: Array<Record<string, unknown>>;
    columns: Array<{ render?: (value: unknown, row: Record<string, unknown>) => ReactNode }>;
  }) => {
    const actionColumn = columns.at(-1);
    return (
      <div>
        {data.map((row) => (
          <div key={String(row.id)}>{actionColumn?.render?.(null, row)}</div>
        ))}
      </div>
    );
  },
}));

const renderView = () =>
  render(
    <MemoryRouter>
      <CashRegisterListView />
    </MemoryRouter>,
  );

const openRegister = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Abrir turno' }));
  return screen.getByRole('dialog', { name: 'Revisar caja · Caja principal' });
};

beforeEach(() => {
  mocks.currencies = ['VES', 'USD'];
  mocks.denominationOptions = { VES: [1, 500, 0.5], USD: [1, 50] };
  mocks.registers = [
    {
      id: 'register-1',
      name: 'Caja principal',
      location: '',
      branchId: '',
      code: 'C1',
      isActive: true,
      balance: 0,
    },
  ];
  mocks.previousClosingDenominations = { VES: { '1': 2, '0.5': 1 }, USD: { '1': 3 } };
  mocks.session = null;
  mocks.openSession.mockReset();
  mocks.openSession.mockResolvedValue({});
});

afterEach(cleanup);

describe('CashRegisterListView Revisar caja drawer', () => {
  it('renders ordered denominations and lets the user adjust counts in a drawer', async () => {
    renderView();
    const dialog = openRegister();

    expect(within(dialog).getByRole('heading', { name: /Revisar caja/ })).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Denominacion' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Cantidad(Billetes)' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Subtotal' }).length,
    ).toBeGreaterThan(0);
    expect(within(dialog).getAllByText('Monedas y fracciones').length).toBeGreaterThan(0);

    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });
    expect(quantity).toHaveValue(0);
    const row = quantity.closest('tr')!;
    expect(within(row).getByRole('cell', { name: /Bs\. 500,00 Bolívar/ })).toBeInTheDocument();
    expect(row.querySelector('svg')).not.toBeNull();

    fireEvent.click(within(row).getByRole('button', { name: 'Aumentar 500' }));
    await waitFor(() => expect(quantity).toHaveValue(1));
    expect(within(row).getByRole('cell', { name: 'Bs. 500,00' })).toBeInTheDocument();
    expect(screen.getByLabelText('Fondo inicial')).toHaveValue(502.5);
  });

  it('submits existing opening denominations, preserves other currencies and keeps openingBalance synchronized', async () => {
    mocks.previousClosingDenominations.JPY = { '1': 9 };
    renderView();
    const dialog = openRegister();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    expect(screen.queryByText(/Yen/)).not.toBeInTheDocument();
    fireEvent.change(quantity, { target: { value: '2' } });
    await waitFor(() => expect(quantity).toHaveValue(2));
    expect(screen.getByLabelText('Fondo inicial')).toHaveValue(1002.5);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Asumir responsabilidad' }));

    await waitFor(() => expect(mocks.openSession).toHaveBeenCalledTimes(1));
    const payload = mocks.openSession.mock.calls[0][0] as {
      openingDenominations: Record<string, Record<string, number>>;
      openingBalances: Array<{ currency: string; amount: number }>;
      openingBalance: number;
    };
    expect(payload.openingDenominations.VES['500']).toBe(2);
    expect(payload.openingDenominations.VES['1']).toBe(2);
    expect(payload.openingDenominations.VES['0.5']).toBe(1);
    expect(payload.openingDenominations.USD).toEqual({ '1': 3 });
    expect(payload.openingDenominations.JPY).toBeUndefined();
    expect(payload.openingBalances.some(({ currency }) => currency === 'JPY')).toBe(false);
    expect(payload.openingBalance).toBe(1002.5);
  });

  it('collapses denominations per currency without losing counts', () => {
    mocks.currencies = ['VES', 'USD', 'CLP'];
    mocks.denominationOptions = { ...mocks.denominationOptions, CLP: [100, 500] };
    renderView();
    const dialog = openRegister();
    const clpSection = within(dialog)
      .getByText(/CLP\$ Peso chileno/)
      .closest('section');
    expect(clpSection).not.toBeNull();
    const clpToggle = within(clpSection!).getByRole('button', { name: /Peso chileno/ });

    expect(clpToggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(clpSection!).queryByRole('columnheader', { name: 'Denominacion' }),
    ).not.toBeInTheDocument();
    expect(within(clpSection!).getByText('CLP$ 0')).toBeInTheDocument();

    fireEvent.click(clpToggle);

    expect(clpToggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(clpSection!).getByRole('columnheader', { name: 'Denominacion' }),
    ).toBeInTheDocument();
    const quantity = within(clpSection!).getByRole('spinbutton', { name: 'Cantidad 100' });
    fireEvent.change(quantity, { target: { value: '3' } });
    expect(quantity).toHaveValue(3);

    fireEvent.click(clpToggle);
    expect(clpToggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(clpSection!).queryByRole('spinbutton', { name: 'Cantidad 100' }),
    ).not.toBeInTheDocument();
    expect(within(clpSection!).getByText(/CLP\$ 300/)).toBeInTheDocument();

    fireEvent.click(clpToggle);
    expect(within(clpSection!).getByRole('spinbutton', { name: 'Cantidad 100' })).toHaveValue(3);
  });

  it('collapses Movimiento manual per currency without losing denominations or amount', () => {
    mocks.session = { id: 'session-1', status: 'open' };
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Movimiento manual' }));
    const dialog = screen.getByRole('dialog', { name: 'Movimiento manual de efectivo' });
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });
    const section = quantity.closest('section')!;
    const toggle = within(section).getByRole('button', { name: /Bolívar/ });
    const monto = within(section).getByLabelText('Monto');

    fireEvent.change(quantity, { target: { value: '3' } });
    fireEvent.change(monto, { target: { value: '1500' } });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(section).queryByRole('spinbutton', { name: 'Cantidad 500' }),
    ).not.toBeInTheDocument();
    expect(within(section).getByLabelText('Monto')).toHaveValue(1500);

    fireEvent.click(toggle);
    expect(within(section).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(3);
    expect(within(section).getByLabelText('Monto')).toHaveValue(1500);
  });

  it('renders ordered physical denominations in Movimiento manual with +/-, subtotal and fractions', () => {
    mocks.session = { id: 'session-1', status: 'open' };
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Movimiento manual' }));
    const dialog = screen.getByRole('dialog', { name: 'Movimiento manual de efectivo' });

    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Denominacion' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Cantidad(Billetes)' }).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByRole('columnheader', { name: 'Subtotal' }).length,
    ).toBeGreaterThan(0);
    expect(within(dialog).getAllByText('Monedas y fracciones').length).toBeGreaterThan(0);

    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });
    const row = quantity.closest('tr')!;
    expect(within(row).getByRole('cell', { name: /Bs\. 500,00 Bolívar/ })).toBeInTheDocument();
    expect(row.querySelector('svg')).not.toBeNull();

    fireEvent.click(within(row).getByRole('button', { name: 'Aumentar 500' }));
    expect(quantity).toHaveValue(1);
    expect(within(row).getByRole('cell', { name: 'Bs. 500,00' })).toBeInTheDocument();
    expect(within(row.closest('section')!).getByLabelText('Monto')).toBeInTheDocument();
  });

  it('cancels and discards only the current unconfirmed draft', () => {
    renderView();
    let dialog = openRegister();
    const quantity = within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' });

    fireEvent.change(quantity, { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(mocks.openSession).not.toHaveBeenCalled();
    dialog = openRegister();
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' })).toHaveValue(0);
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Cantidad 500' }).closest('tr'),
    ).not.toBeNull();
  });
});
