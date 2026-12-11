import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountDetailDrawer } from '@/modules/cash/components/AccountDetailDrawer';

const mocks = vi.hoisted(() => ({
  kind: '',
  id: null as string | null,
  mutateAsync: vi.fn(),
  isPending: false,
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('@/modules/cash/hooks/useAccountMovements', () => ({
  useAccountMovements: () => ({
    data: {
      account: { id: 'a1', name: 'Cuenta', currency: 'USD', balance: 100, isActive: true },
      movements: [],
    },
    isLoading: false,
  }),
  useCreateAccountOutflow: (kind: string, id: string | null) => {
    mocks.kind = kind;
    mocks.id = id;
    return { mutateAsync: mocks.mutateAsync, isPending: mocks.isPending };
  },
}));

const renderDrawer = (kind: 'BANK' | 'WALLET' = 'BANK', active = true) => {
  mocks.kind = '';
  mocks.id = null;
  render(<AccountDetailDrawer kind={kind} accountId="a1" isOpen onClose={vi.fn()} />);
  if (!active) return;
};

beforeEach(() => {
  mocks.mutateAsync.mockReset();
  mocks.mutateAsync.mockResolvedValue({});
  mocks.isPending = false;
});

afterEach(cleanup);

describe('AccountDetailDrawer outflows', () => {
  it('registers a bank account outflow with amount and optional concept', async () => {
    renderDrawer('BANK');
    expect(screen.queryByRole('button', { name: 'Registrar salida' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));

    expect(mocks.kind).toBe('BANK');
    expect(mocks.id).toBe('a1');
    fireEvent.change(screen.getByLabelText('Monto en USD'), { target: { value: '25.50' } });
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: ' Retiro ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));

    await waitFor(() =>
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ amount: 25.5, description: 'Retiro' }),
    );
  });

  it('registers wallet outflows without a concept', async () => {
    renderDrawer('WALLET');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));
    expect(mocks.kind).toBe('WALLET');
    expect(mocks.id).toBe('a1');

    fireEvent.change(screen.getByLabelText('Monto en USD'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));

    await waitFor(() =>
      expect(mocks.mutateAsync).toHaveBeenCalledWith({ amount: 10, description: undefined }),
    );
  });

  it('rejects non-positive amounts and shows API errors', async () => {
    renderDrawer('BANK');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }));
    const amount = screen.getByLabelText('Monto en USD');
    const submit = screen.getByRole('button', { name: 'Registrar salida' });

    fireEvent.change(amount, { target: { value: '0' } });
    // Native required/min validation is bypassed in jsdom only when dispatching submit on the form.
    fireEvent.submit(screen.getByRole('button', { name: 'Registrar salida' }).closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('El monto debe ser mayor a cero.');
    expect(mocks.mutateAsync).not.toHaveBeenCalled();

    mocks.mutateAsync.mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: 'Insufficient bank account balance' } },
    });
    fireEvent.change(amount, { target: { value: '500' } });
    fireEvent.click(submit);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Insufficient bank account balance'),
    );
  });
});
