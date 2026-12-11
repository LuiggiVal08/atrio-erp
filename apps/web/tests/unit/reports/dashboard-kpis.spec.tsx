import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KpiConfiguratorModal } from '@/modules/reports/components/KpiConfiguratorModal';
import {
  DEFAULT_DASHBOARD_KPIS,
  KPI_CATALOG,
  MAX_DASHBOARD_KPIS,
} from '@/modules/reports/lib/dashboard-kpis';
import { useReportsStore } from '@/modules/reports/store/reports-store';

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'USD' }));

const SCOPE_A = 'tenant-1:user-1';
const SCOPE_B = 'tenant-2:user-9';

function resetStore() {
  useReportsStore.setState({ dashboardLayouts: {}, dashboardKpis: {} });
  localStorage.clear();
}

describe('reports store — customizable KPIs', () => {
  beforeEach(resetStore);
  afterEach(cleanup);

  it('returns the 4 default KPIs when no custom selection is saved', () => {
    expect(useReportsStore.getState().getDashboardKpis(SCOPE_A)).toEqual(DEFAULT_DASHBOARD_KPIS);
    expect(DEFAULT_DASHBOARD_KPIS).toHaveLength(MAX_DASHBOARD_KPIS);
  });

  it('enforces the maximum of 4 KPIs and deduplicates entries', () => {
    useReportsStore
      .getState()
      .setDashboardKpis(SCOPE_A, [
        'todaySales',
        'todaySales',
        'activeClients',
        'pendingOrders',
        'outOfStockProducts',
        'periodIncome',
      ]);

    expect(useReportsStore.getState().getDashboardKpis(SCOPE_A)).toEqual([
      'todaySales',
      'activeClients',
      'pendingOrders',
      'outOfStockProducts',
    ]);
  });

  it('keeps KPI selections isolated per tenant and user scope', () => {
    useReportsStore
      .getState()
      .setDashboardKpis(SCOPE_A, ['todaySales', 'activeClients', 'pendingOrders', 'periodBalance']);

    expect(useReportsStore.getState().getDashboardKpis(SCOPE_A)).toEqual([
      'todaySales',
      'activeClients',
      'pendingOrders',
      'periodBalance',
    ]);
    expect(useReportsStore.getState().getDashboardKpis(SCOPE_B)).toEqual(DEFAULT_DASHBOARD_KPIS);
  });

  it('restores the default 4 KPIs when reset', () => {
    useReportsStore.getState().setDashboardKpis(SCOPE_A, ['todaySales', 'activeClients']);
    useReportsStore.getState().resetDashboardKpis(SCOPE_A);

    expect(useReportsStore.getState().getDashboardKpis(SCOPE_A)).toEqual(DEFAULT_DASHBOARD_KPIS);
  });
});

describe('KpiConfiguratorModal', () => {
  afterEach(cleanup);

  it('exposes the expanded catalog, enforces the 4-card limit, and saves the chosen metrics', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <KpiConfiguratorModal
        open
        selectedKpis={[...DEFAULT_DASHBOARD_KPIS]}
        summary={{
          todaySales: 450,
          monthSales: 12000,
          monthSalesPrev: 10000,
          salesChange: 20,
          activeClients: 38,
          lowStockProducts: 5,
          todayCashMovements: 14,
          pendingOrders: 3,
          ticketAverage: 120,
          todayOrderCount: 6,
          outOfStockProducts: 2,
        }}
        financial={{
          period: { from: '2026-12-01', to: '2026-12-06' },
          income: 12000,
          expenses: 4000,
          balance: 8000,
          breakdown: { salesIncome: 12000, purchaseExpenses: 3500, pettyCashExpenses: 500 },
        }}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    expect(KPI_CATALOG.length).toBeGreaterThanOrEqual(12);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('4 / 4')).toBeInTheDocument();

    // Unselected metric should be disabled while 4 are active
    const activeClientsToggle = within(dialog).getByRole('checkbox', { name: /Clientes activos/i });
    expect(activeClientsToggle).toBeDisabled();

    // Remove one active KPI, then pick Active Clients
    const lowStockToggle = within(dialog).getByRole('checkbox', { name: /Stock bajo/i });
    await user.click(lowStockToggle);
    expect(within(dialog).getByText('3 / 4')).toBeInTheDocument();
    expect(activeClientsToggle).toBeEnabled();

    await user.click(activeClientsToggle);
    expect(within(dialog).getByText('4 / 4')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Guardar/i }));
    expect(onSave).toHaveBeenCalledWith([
      'monthSales',
      'ticketAverage',
      'todayOrderCount',
      'activeClients',
    ]);
  });

  it('restores the default selection when the user resets the configuration', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();

    render(
      <KpiConfiguratorModal
        open
        selectedKpis={['monthSales']}
        onSave={vi.fn()}
        onReset={onReset}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('1 / 4')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Restablecer/i }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByText('4 / 4')).toBeInTheDocument();
  });
});
