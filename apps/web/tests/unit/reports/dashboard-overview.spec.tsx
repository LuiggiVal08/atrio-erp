import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BarChart3 } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KpiCard } from '@/modules/reports/components/KpiCard';
import { ReportBanner } from '@/modules/reports/components/ReportBanner';

const spies = vi.hoisted(() => ({ mutate: vi.fn() }));
const bannerState = vi.hoisted(() => ({ pending: false }));

vi.mock('@/modules/reports/hooks/useReports', () => ({
  useRequestExport: () => ({ mutate: spies.mutate, isPending: bannerState.pending }),
}));

vi.mock('@/core/hooks/useCountUp', () => ({ useCountUp: (value: number) => value }));

vi.mock('@/core/services/toast-service', () => ({
  toastService: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

afterEach(cleanup);

describe('dashboard overview', () => {
  it('shows the previous month amount in the comparison label', () => {
    render(
      <KpiCard
        title="Facturación mensual"
        value={100}
        change={-100}
        comparisonLabel="vs. mes anterior ($206.50)"
        icon={BarChart3}
      />,
    );

    expect(screen.getByText('vs. mes anterior ($206.50)')).toBeTruthy();
    expect(screen.getByText('↓ 100.0%')).toBeTruthy();
  });

  it('renders counts without a currency symbol', () => {
    render(<KpiCard title="Órdenes del día" value={7} format="number" icon={BarChart3} />);

    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.queryByText(/Bs/)).toBeNull();
  });

  it('renders a navigable link when a target is provided', () => {
    render(
      <MemoryRouter>
        <KpiCard
          title="Órdenes del día"
          value={7}
          format="number"
          icon={BarChart3}
          to="/pos/orders?preset=today"
        />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: /Órdenes del día/ });
    expect(link.getAttribute('href')).toBe('/pos/orders?preset=today');
  });

  it('requests a weekly sales report from the banner', () => {
    spies.mutate.mockReset();
    render(<ReportBanner />);
    fireEvent.click(screen.getByRole('button', { name: /Reporte semanal/ }));

    expect(spies.mutate).toHaveBeenCalledTimes(1);
    const payload = spies.mutate.mock.calls[0][0];
    expect(payload.reportType).toBe('SALES');
    expect(payload.format).toBe('PDF');
    expect(payload.dateFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(payload.dateTo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
