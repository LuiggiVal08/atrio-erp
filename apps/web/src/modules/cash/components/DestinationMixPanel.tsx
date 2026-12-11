import { useMemo, useState } from 'react';

import { useTranslation } from '@/shared/hooks/useTranslation';

import { useDestinationSummary } from '../hooks/useDestinationSummary';
import { DestinationMixChart } from './DestinationMixChart';

type PeriodPreset = '7d' | '30d' | '6m';

const PERIODS: PeriodPreset[] = ['7d', '30d', '6m'];

const toDateInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function rangeForPreset(preset: PeriodPreset) {
  const end = new Date();
  const start = new Date();
  if (preset === '7d') start.setDate(end.getDate() - 6);
  if (preset === '30d') start.setDate(end.getDate() - 29);
  if (preset === '6m') start.setDate(end.getDate() - 179);
  return { from: toDateInput(start), to: toDateInput(end) };
}

const LABEL_KEYS: Record<PeriodPreset, string> = {
  '7d': 'cash.destinationMix.period7d',
  '30d': 'cash.destinationMix.period30d',
  '6m': 'cash.destinationMix.period6m',
};

export function DestinationMixPanel() {
  const { t } = useTranslation();
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const range = useMemo(() => rangeForPreset(preset), [preset]);
  const { data, isPending, isFetching } = useDestinationSummary(range.from, range.to);

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-text-primary">
            {t('cash.destinationMix.title')}
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">{t('cash.destinationMix.subtitle')}</p>
        </div>
        <div
          role="group"
          aria-label={t('cash.destinationMix.title')}
          className="inline-flex shrink-0 rounded-lg border border-border bg-surface p-0.5 text-xs"
        >
          {PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              aria-pressed={preset === period}
              onClick={() => setPreset(period)}
              className="min-h-9 rounded-md px-2.5 py-1 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
            >
              {t(LABEL_KEYS[period])}
            </button>
          ))}
        </div>
      </div>
      <DestinationMixChart
        data={data}
        isLoading={isPending}
        isFetching={isFetching && !isPending}
        heightClass="h-64 sm:h-72"
      />
    </section>
  );
}
