import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StatusBar, formatRateUpdatedAt } from '@/core/components/StatusBar';
import { useSyncStatus } from '@/core/hooks/useSyncStatus';
import { toastService } from '@/core/services/toast-service';

interface MockSession {
  id: string;
  cashRegisterId: string;
  cashRegisterName: string;
  userId: string;
  userName: string;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  trainingMode: boolean;
}

const mocks = vi.hoisted(() => ({
  session: null as MockSession | null,
  rates: [] as Array<{
    id: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: string;
    source: string;
    provider: string | null;
  }>,
}));

vi.mock('@/core/hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => true,
}));

vi.mock('@/core/hooks/useNetworkLatency', () => ({
  useNetworkLatency: () => 18,
}));

vi.mock('@/core/hooks/useSyncStatus', () => ({
  useSyncStatus: vi.fn(() => ({
    status: 'synced',
    pendingCount: 0,
    incompleteCount: 0,
    discardIncomplete: vi.fn(),
  })),
}));

vi.mock('@/modules/localization/hooks/useCurrencyRates', () => ({
  useCurrencyRates: () => ({
    data: mocks.rates,
    isLoading: false,
  }),
}));

vi.mock('@/core/tenant/store', () => ({
  useTenantStore: (selector: (state: { activeTenantId: string }) => unknown) =>
    selector({ activeTenantId: 'tenant-1' }),
}));

vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({
    data: {
      baseCurrency: 'VES',
      settings: { foreignCurrency: 'USD' },
    },
  }),
}));

vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({
    data: [
      {
        id: 'register-1',
        code: 'CAJA-02',
        name: 'Caja rápida',
        currency: 'VES',
        balance: 0,
        isActive: true,
        createdAt: '',
      },
    ],
  }),
}));

vi.mock('@/modules/pos/store/pos-store', () => ({
  usePosStore: (selector: (state: { session: MockSession | null }) => unknown) =>
    selector({ session: mocks.session }),
}));

const today = new Date().toISOString();

describe('StatusBar', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    mocks.session = null;
    mocks.rates = [
      {
        id: '1',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 850,
        date: '2026-10-30',
        source: 'manual',
        provider: null,
      },
      {
        id: '2',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 885.74,
        date: today,
        source: 'manual',
        provider: null,
      },
    ];
  });

  it('shows connection, network latency, sync, latest rate, update time, active shift, and current time', () => {
    mocks.session = {
      id: 'session-1',
      cashRegisterId: 'register-1',
      cashRegisterName: 'Caja rápida',
      userId: 'user-1',
      userName: 'Cajero',
      openedAt: new Date(Date.now() - 27_000).toISOString(),
      status: 'OPEN',
      trainingMode: false,
    };

    render(<StatusBar />);

    expect(screen.getByText('Conectado')).toBeTruthy();
    expect(screen.getByText('18 ms')).toBeTruthy();
    expect(screen.getByText('Sincronizado')).toBeTruthy();
    expect(screen.getByText('1 US$ = 885,74 Bs.')).toBeTruthy();
    expect(screen.getByText(/Actualizado hoy,/)).toBeTruthy();
    expect(screen.getByText('Turno activo: CAJA-02')).toBeTruthy();
    expect(screen.getByLabelText('Hora actual').textContent).toMatch(/\d{1,2}:\d{2}/);
  });

  it('shows explicit inactive shift while keeping current time', () => {
    render(<StatusBar />);

    expect(screen.getByText('Sin turno activo')).toBeTruthy();
    expect(screen.getByLabelText('Hora actual').textContent).toMatch(/\d{1,2}:\d{2}/);
  });

  it('accidentally pressing × only opens Sileo confirmation; it does not discard pending work', async () => {
    const user = userEvent.setup();
    const discardIncomplete = vi.fn();
    vi.mocked(useSyncStatus).mockReturnValue({
      status: 'pending',
      pendingCount: 1,
      incompleteCount: 1,
      discardIncomplete,
    });
    const confirm = vi.spyOn(toastService, 'confirm').mockReturnValue('toast-1');

    render(<StatusBar />);
    await user.click(screen.getByRole('button', { name: 'Descartar pendientes incompletos' }));

    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0]?.[0].description).toMatch(/Cierra o cancela.*no eliminar nada/);
    expect(discardIncomplete).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});

describe('status formatting', () => {
  it('formats rate updates for today without inventing a time', () => {
    const now = new Date(2026, 11, 9, 10, 30);
    expect(formatRateUpdatedAt('2026-12-09', now)).toBe('Actualizado hoy');
    expect(formatRateUpdatedAt('', now)).toBe('Sin actualización');
    expect(formatRateUpdatedAt('not-a-date', now)).toBe('Sin actualización');
  });

  it('formats today’s timestamp in 12-hour time', () => {
    const now = new Date(2026, 11, 9, 10, 30);
    const updatedAt = new Date(2026, 11, 9, 8, 30).toISOString();
    expect(formatRateUpdatedAt(updatedAt, now)).toBe('Actualizado hoy, 08:30 AM');
  });
});
