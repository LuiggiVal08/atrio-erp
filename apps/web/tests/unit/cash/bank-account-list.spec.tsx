import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BankAccountListView } from '@/modules/cash/views/BankAccountListView';

const state = vi.hoisted(() => ({
  createAccount: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
  updateAccount: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
  createWallet: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
  updateWallet: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({ data, columns }: any) => (
    <div>
      {data.map((row: any) => (
        <div key={row.id}>
          {columns.find((column: any) => column.key === 'actions').render(null, row)}
        </div>
      ))}
    </div>
  ),
}));

vi.mock('@/modules/cash/hooks/useBankAccounts', () => ({
  useBankAccounts: () => ({
    data: [
      {
        id: 'acc-1',
        name: 'Cuenta principal',
        bankName: 'BVC',
        accountNumber: '0001',
        accountType: 'checking',
        currency: 'VED',
        isActive: true,
      },
    ],
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));

vi.mock('@/modules/cash/hooks/useWallets', () => ({
  useWallets: () => ({
    data: [
      {
        id: 'wal-1',
        name: 'Zinli principal',
        provider: 'ZINLI',
        reference: '0424-1234567',
        currency: 'VED',
        isActive: true,
      },
    ],
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/modules/cash/hooks/useDestinationSummary', () => ({
  useDestinationSummary: () => ({ data: undefined, isPending: false, isFetching: false }),
}));
vi.mock('@/modules/cash/hooks/useCreateBankAccount', () => ({
  useCreateBankAccount: () => state.createAccount,
}));
vi.mock('@/modules/cash/hooks/useUpdateBankAccount', () => ({
  useUpdateBankAccount: () => state.updateAccount,
}));
vi.mock('@/modules/cash/hooks/useCreateWallet', () => ({
  useCreateWallet: () => state.createWallet,
}));
vi.mock('@/modules/cash/hooks/useUpdateWallet', () => ({
  useUpdateWallet: () => state.updateWallet,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BankAccountListView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BankAccountListView drawer', () => {
  it('opens the create drawer', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: /common.create/ }));

    expect(screen.getByLabelText(/cash.bankAccounts.name/)).toBeTruthy();
  });

  it('prefills the drawer and updates the selected account', async () => {
    renderView();

    fireEvent.click(screen.getAllByRole('button', { name: 'common.edit' })[0]);

    await waitFor(() =>
      expect((screen.getByLabelText(/cash.bankAccounts.name/) as HTMLInputElement).value).toBe(
        'Cuenta principal',
      ),
    );
    expect((screen.getByLabelText(/cash.bankAccounts.bank/) as HTMLInputElement).value).toBe('BVC');

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    await waitFor(() => expect(state.updateAccount.mutateAsync).toHaveBeenCalledTimes(1));
    expect(state.updateAccount.mutateAsync).toHaveBeenCalledWith({
      id: 'acc-1',
      data: expect.objectContaining({
        name: 'Cuenta principal',
        bankName: 'BVC',
        accountNumber: '0001',
        currency: 'VES',
      }),
    });
    expect(state.createAccount.mutateAsync).not.toHaveBeenCalled();
  });

  it('prefills the drawer and updates the selected wallet', async () => {
    renderView();

    fireEvent.click(screen.getAllByRole('button', { name: 'common.edit' })[1]);

    await waitFor(() =>
      expect((screen.getByLabelText(/cash.bankAccounts.name/) as HTMLInputElement).value).toBe(
        'Zinli principal',
      ),
    );
    expect((screen.getByLabelText(/Identificador \/ referencia/) as HTMLInputElement).value).toBe(
      '0424-1234567',
    );

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }));

    await waitFor(() => expect(state.updateWallet.mutateAsync).toHaveBeenCalledTimes(1));
    expect(state.updateWallet.mutateAsync).toHaveBeenCalledWith({
      id: 'wal-1',
      data: expect.objectContaining({
        name: 'Zinli principal',
        provider: 'ZINLI',
        reference: '0424-1234567',
        currency: 'VES',
      }),
    });
    expect(state.updateAccount.mutateAsync).not.toHaveBeenCalled();
  });
});
