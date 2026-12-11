import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PaymentMethodListView } from '@/modules/cash/views/PaymentMethodListView';

const state = vi.hoisted(() => ({
  createMethod: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
  updateMethod: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
  tenant: {
    country: 'VE',
    baseCurrency: 'VES',
    isSpecialTaxpayer: true,
    localization: { features: { requiresIgtf: true, supportsSpecialTaxpayer: true } },
  },
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({ data, columns }: any) => (
    <div>
      {data.map((row: any) => (
        <div key={row.id}>
          <span>{columns.find((column: any) => column.key === 'type').render(row.type, row)}</span>
          <span>
            {columns
              .find((column: any) => column.key === 'commissionRate')
              .render(row.commissionRate, row)}
          </span>
          {columns.find((column: any) => column.key === 'applyTransactionTax') && (
            <span>
              {columns
                .find((column: any) => column.key === 'applyTransactionTax')
                .render(row.applyTransactionTax, row)}
            </span>
          )}
          <span>
            {columns.find((column: any) => column.key === 'defaultAccountId').render(null, row)}
          </span>
          <span>{columns.find((column: any) => column.key === 'actions').render(null, row)}</span>
        </div>
      ))}
    </div>
  ),
}));

vi.mock('@/modules/cash/hooks/usePaymentMethods', () => ({
  usePaymentMethods: () => ({
    data: [
      {
        id: 'pm-1',
        name: 'Pago móvil',
        type: 'DIGITAL',
        destinationType: 'WALLET',
        commissionRate: 0.025,
        defaultWalletId: 'wal-1',
        isActive: true,
      },
      {
        id: 'pm-2',
        name: 'Pago móvil BDV',
        type: 'DIGITAL',
        destinationType: 'BANK_ACCOUNT',
        commissionRate: 0,
        isActive: true,
      },
      {
        id: 'pm-3',
        name: 'Punto de Venta / Débito',
        type: 'CARD_POS',
        destinationType: 'BANK_ACCOUNT',
        commissionRate: 0,
        defaultAccountId: 'acc-1',
        isActive: true,
        applyTransactionTax: true,
      },
      {
        id: 'pm-system-cash',
        name: 'Efectivo',
        type: 'CASH',
        destinationType: 'CASH_DRAWER',
        commissionRate: 0,
        isActive: true,
        isSystem: true,
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));

vi.mock('@/modules/cash/hooks/useBankAccounts', () => ({
  useBankAccounts: () => ({
    data: [
      {
        id: 'acc-1',
        name: 'Banesco principal',
        bankName: 'Banesco',
        accountNumber: '****1234',
        currency: 'VES',
        isActive: true,
      },
    ],
  }),
}));
vi.mock('@/modules/cash/hooks/useWallets', () => ({
  useWallets: () => ({
    data: [
      { id: 'wal-1', name: 'Zinli principal', provider: 'ZINLI', currency: 'USD', isActive: true },
    ],
  }),
}));
vi.mock('@/modules/cash/hooks/useCreatePaymentMethod', () => ({
  useCreatePaymentMethod: () => state.createMethod,
}));
vi.mock('@/modules/cash/hooks/useUpdatePaymentMethod', () => ({
  useUpdatePaymentMethod: () => state.updateMethod,
}));
vi.mock('@/modules/localization/hooks/useTaxes', () => ({
  useTaxes: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({ data: state.tenant }),
}));
vi.mock('@/core/tenant/store', () => ({
  useTenantStore: (selector: (value: { activeTenantId: string }) => unknown) =>
    selector({ activeTenantId: 'tenant-1' }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.tenant = {
    country: 'VE',
    baseCurrency: 'VES',
    isSpecialTaxpayer: true,
    localization: { features: { requiresIgtf: true, supportsSpecialTaxpayer: true } },
  };
});

describe('PaymentMethodListView drawer', () => {
  it('opens the create drawer and creates a method', async () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /common.create/ }));

    expect(screen.getByText('cash.paymentMethodForm.create')).toBeTruthy();
    expect(screen.getByRole('dialog').querySelector('svg.lucide-arrow-left-right')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /common.create/ })).toBeNull();

    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: 'Punto POS' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    await waitFor(() => expect(state.createMethod.mutateAsync).toHaveBeenCalledTimes(1));
    expect(state.createMethod.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Punto POS',
        type: 'TRANSFER',
        destinationType: 'BANK_ACCOUNT',
      }),
    );
  });

  it('autoselecciona y guarda la única billetera como destino por defecto', async () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /common.create/ }));
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: 'Zinli' } });
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'DIGITAL' } });
    fireEvent.change(screen.getByLabelText('Destino al cobrar'), { target: { value: 'WALLET' } });

    await waitFor(() =>
      expect(
        (screen.getByLabelText('Billetera por defecto (opcional)') as HTMLSelectElement).value,
      ).toBe('wal-1'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    await waitFor(() => expect(state.createMethod.mutateAsync).toHaveBeenCalledTimes(1));
    expect(state.createMethod.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Zinli',
        type: 'DIGITAL',
        destinationType: 'WALLET',
        defaultWalletId: 'wal-1',
      }),
    );
  });

  it('prefills the drawer and updates the selected method', async () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    expect(document.querySelector('svg.lucide-smartphone')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);

    await waitFor(() =>
      expect((screen.getByLabelText(/Nombre/) as HTMLInputElement).value).toBe('Pago móvil'),
    );
    expect(screen.getByText('cash.paymentMethodForm.edit')).toBeTruthy();
    expect(screen.getByRole('dialog').querySelector('svg.lucide-smartphone')).toBeTruthy();
    expect((screen.getByLabelText('Tipo') as HTMLSelectElement).value).toBe('DIGITAL');
    expect((screen.getByLabelText('Destino al cobrar') as HTMLSelectElement).value).toBe('WALLET');
    expect(
      (screen.getByLabelText('Billetera por defecto (opcional)') as HTMLSelectElement).value,
    ).toBe('wal-1');

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    await waitFor(() => expect(state.updateMethod.mutateAsync).toHaveBeenCalledTimes(1));
    expect(state.updateMethod.mutateAsync).toHaveBeenCalledWith({
      id: 'pm-1',
      data: expect.objectContaining({
        name: 'Pago móvil',
        type: 'DIGITAL',
        destinationType: 'WALLET',
        commissionRate: 0.025,
        defaultWalletId: 'wal-1',
        isActive: true,
      }),
    });
    expect(state.createMethod.mutateAsync).not.toHaveBeenCalled();
  });

  it('opens the system cash method with locked core fields', () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    const editButtons = screen.getAllByRole('button', { name: 'Editar' });
    expect(editButtons).toHaveLength(4);

    fireEvent.click(editButtons[3]);

    expect(screen.getByText(/Método del sistema/)).toBeTruthy();
    expect(screen.getByLabelText(/Nombre/)).toBeDisabled();
  });

  it('renders configured default accounts and wallets in the list', () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    expect(screen.getByText('Zinli principal')).toBeTruthy();
    expect(screen.getByText('Banesco principal')).toBeTruthy();
  });

  it('shows the commission for every method, including zero percent', () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    expect(screen.getByText(/2,5/)).toBeTruthy();
    expect(screen.getAllByText('Sin recargo').length).toBeGreaterThan(0);
  });

  it('shows the IGTF state and warns about active foreign-currency methods without IGTF', () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('Exento de IGTF').length).toBeGreaterThan(0);
    expect(screen.getByText('IGTF (3%)')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'métodos activos en divisas sin IGTF configurado',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Pago móvil');
  });

  it('shows contextual IGTF guidance while editing a foreign-currency method', async () => {
    render(
      <MemoryRouter>
        <PaymentMethodListView />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);

    await waitFor(() => {
      expect(screen.getByRole('dialog').querySelector('[role="alert"]')).toHaveTextContent(
        'recibe en USD',
      );
      expect(screen.getAllByText('Aplica IGTF (3%)').length).toBeGreaterThan(0);
    });
  });
});
