import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CurrencyRate } from '@/modules/localization/hooks/useCurrencyRates';
import {
  buildRateHistoryChartData,
  CurrencyRateHistoryChart,
  getRateHistoryPresetDates,
} from '@/modules/localization/views/CurrencyRateHistoryChart';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  LineChart: ({
    data,
    children,
  }: {
    data: Array<Record<string, unknown>>;
    children: ReactNode;
  }) => (
    <div data-testid="rate-chart" data-chart-data={JSON.stringify(data)}>
      {children}
    </div>
  ),
  Line: ({ dataKey }: { dataKey: string }) => (
    <div data-testid="rate-series" data-series={dataKey} />
  ),
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
});

const makeRate = (
  fromCurrency: string,
  toCurrency: string,
  rate: number,
  date: string,
): CurrencyRate => ({
  id: `${fromCurrency}-${toCurrency}-${date}`,
  fromCurrency,
  toCurrency,
  rate,
  date: `${date}T00:00:00.000Z`,
  source: 'manual',
  provider: null,
});

const rates = [
  makeRate('USD', 'VES', 360, '2026-12-04'),
  makeRate('USD', 'VES', 350, '2026-12-01'),
  makeRate('EUR', 'VES', 400, '2026-11-03'),
  makeRate('GBP', 'VES', 500, '2026-09-06'),
  makeRate('USD', 'EUR', 1.1, '2026-12-03'),
  makeRate('VES', 'USD', 0.0027, '2026-12-03'),
];

describe('currency rate history chart', () => {
  it('uses the rolling date presets and includes their boundary dates', () => {
    const now = new Date('2026-12-04T12:00:00.000Z');

    expect(getRateHistoryPresetDates('week', now)).toEqual({
      startDate: '2026-11-28',
      endDate: '2026-12-04',
    });
    expect(getRateHistoryPresetDates('90days', now)).toEqual({
      startDate: '2026-09-06',
      endDate: '2026-12-04',
    });
    expect(getRateHistoryPresetDates('year', now)).toEqual({
      startDate: '2025-12-04',
      endDate: '2026-12-04',
    });
  });

  it('plots only selected reference-to-base observations within the active range', () => {
    const chartData = buildRateHistoryChartData(
      rates,
      ['USD', 'EUR'],
      'VES',
      '2026-11-01',
      '2026-12-04',
    );

    expect(chartData.map((point) => point.date)).toEqual([
      '2026-11-03',
      '2026-12-01',
      '2026-12-04',
    ]);
    expect(chartData[0].EUR).toBe(400);
    expect(chartData[1].USD).toBe(350);
    expect(chartData[1].EUR).toBeUndefined();
  });

  it('changes the displayed dates and lets users hide individual currency series', () => {
    render(
      <CurrencyRateHistoryChart
        rates={rates}
        baseCurrency="VES"
        currencies={['USD', 'EUR', 'GBP']}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'localization.currencyRate.historyRange90Days' }),
    );
    const chart = screen.getByTestId('rate-chart');
    expect(JSON.parse(chart.getAttribute('data-chart-data') ?? '[]')).toHaveLength(4);

    fireEvent.click(
      screen.getByRole('button', { name: 'localization.currencyRate.historyRangeCustom' }),
    );
    fireEvent.change(screen.getByLabelText('localization.currencyRate.historyStartDate'), {
      target: { value: '2026-11-01' },
    });
    fireEvent.change(screen.getByLabelText('localization.currencyRate.historyEndDate'), {
      target: { value: '2026-11-30' },
    });
    expect(
      JSON.parse(chart.getAttribute('data-chart-data') ?? '[]').map(
        (point: { date: string }) => point.date,
      ),
    ).toEqual(['2026-11-03']);

    fireEvent.click(screen.getByRole('checkbox', { name: 'USD' }));
    expect(
      screen.getAllByTestId('rate-series').map((line) => line.getAttribute('data-series')),
    ).toEqual(['EUR', 'GBP']);
  });

  it('shows an empty state when the selected period has no saved observations', () => {
    render(<CurrencyRateHistoryChart rates={[]} baseCurrency="VES" currencies={['USD']} />);

    expect(screen.getByText('localization.currencyRate.historyNoData')).toBeTruthy();
  });
});
