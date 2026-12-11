import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DestinationMixChart } from '@/modules/cash/components/DestinationMixChart';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));
vi.mock('@/shared/hooks/useBaseCurrency', () => ({
  useBaseCurrency: () => 'VES',
}));
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  LineChart: ({ children }: any) => <div>{children}</div>,
  Line: ({ type }: { type: string }) => (
    <div data-testid="destination-line" data-interpolation={type} />
  ),
  XAxis: () => <div />,
  YAxis: () => <div />,
  CartesianGrid: () => <div />,
  Tooltip: () => <div />,
}));

afterEach(cleanup);

const summary = {
  currency: 'VES',
  period: { from: '2026-12-01', to: '2026-12-03' },
  totals: { gross: 400, deductions: 60, net: 340, cash: 200, bank: 100, wallet: 40 },
  days: [
    { date: '2026-12-01', cash: 200, bank: 100, wallet: 0, total: 300 },
    { date: '2026-12-02', cash: 0, bank: 0, wallet: 0, total: 0 },
    { date: '2026-12-03', cash: 0, bank: 0, wallet: 40, total: 40 },
  ],
};

describe('DestinationMixChart', () => {
  it('shows the amount moved by destination without the summary block', () => {
    render(<DestinationMixChart data={summary} />);

    expect(screen.queryByText('cash.destinationMix.net')).toBeNull();
    expect(screen.queryByText(/cash.destinationMix.gross/)).toBeNull();
    expect(screen.getByText('cash.destinationMix.note')).toBeTruthy();
    expect(screen.getByText('cash.destinationMix.cash')).toBeTruthy();
    expect(screen.getByText('cash.destinationMix.bank')).toBeTruthy();
    expect(screen.getByText('cash.destinationMix.wallet')).toBeTruthy();
    expect(screen.getByText('Bs. 200,00')).toBeTruthy();
    expect(screen.getByText('Bs. 100,00')).toBeTruthy();
    expect(screen.getByText('Bs. 40,00')).toBeTruthy();
  });

  it('renders smooth monotone lines for each destination', () => {
    render(<DestinationMixChart data={summary} />);

    const lines = screen.getAllByTestId('destination-line');
    expect(lines).toHaveLength(3);
    expect(lines.every((line) => line.getAttribute('data-interpolation') === 'monotone')).toBe(
      true,
    );
  });

  it('shows an empty state when nothing was collected', () => {
    render(
      <DestinationMixChart
        data={{
          ...summary,
          totals: { gross: 0, deductions: 0, net: 0, cash: 0, bank: 0, wallet: 0 },
          days: summary.days.map((day) => ({ ...day, cash: 0, bank: 0, wallet: 0, total: 0 })),
        }}
      />,
    );

    expect(screen.getByText('cash.destinationMix.empty')).toBeTruthy();
  });
});
