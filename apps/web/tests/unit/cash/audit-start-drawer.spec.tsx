import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuditStartDrawer } from '@/modules/cash/components/AuditStartDrawer';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));
vi.mock('@/core/auth/store', () => ({ useAuthStore: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({ data: [{ id: 'reg-1', name: 'Caja 1' }] }),
}));
vi.mock('@/modules/sales/hooks/usePosSessions', () => ({
  usePosSessions: () => ({
    data: [{ id: 'session-1', cashRegisterId: 'reg-1', userId: 'user-1', status: 'open' }],
    isLoading: false,
  }),
}));
vi.mock('@/modules/cash/hooks/useCashRegisterDetail', () => ({
  useCashRegisterDetail: () => ({ data: { totals: {} }, isLoading: false }),
}));
vi.mock('@/modules/cash/components/CashTurnSummary', () => ({
  CashTurnSummary: () => <div data-testid="turn-summary" />,
}));

afterEach(() => cleanup());

describe('AuditStartDrawer', () => {
  it('lists open shifts and starts the audit for the selected one', async () => {
    const onStart = vi.fn();
    render(
      <AuditStartDrawer
        open
        onClose={vi.fn()}
        registerId="reg-1"
        onRegisterChange={vi.fn()}
        onStart={onStart}
      />,
    );

    expect(screen.getByRole('option', { name: /Caja 1/ })).toBeInTheDocument();
    expect(screen.getByTestId('turn-summary')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'cash.audit.start' }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('disables start when there is no open shift', () => {
    render(
      <AuditStartDrawer
        open
        onClose={vi.fn()}
        registerId=""
        onRegisterChange={vi.fn()}
        onStart={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'cash.audit.start' })).toBeDisabled();
  });
});
