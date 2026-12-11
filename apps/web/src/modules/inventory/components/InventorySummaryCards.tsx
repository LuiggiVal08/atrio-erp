import { Box, Calendar, HeartPulse, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { AnimatedBar } from '@/core/components/AnimatedBar';
import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  getCurrencyDigits,
  getCurrencyLocale,
  getCurrencySymbol,
  normalizeCurrency,
} from '@/shared/lib/currency';
import { formatMoney, formatNumber } from '@/shared/lib/format';

import { useInventorySummary } from '../hooks/useInventorySummary';

const kpiGridClassName =
  'mb-[16px] grid gap-[16px] md:grid-cols-2 lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_minmax(0,1fr)]';
const categoryColors = [
  '#0ea5e9',
  '#14b8a6',
  '#3b82f6',
  '#6366f1',
  '#f59e0b',
  '#ef4444',
  '#10b981',
  '#a855f7',
];

export function InventorySummaryCards() {
  const { t, locale } = useTranslation();
  const { data, isPending, isError, refetch } = useInventorySummary();

  if (isPending) {
    return (
      <div role="status" className={kpiGridClassName}>
        <span className="sr-only">{t('inventory.summary.loading')}</span>
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} className="h-[165px]" lines={4} />
        ))}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div
        role="alert"
        className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-border bg-surface p-4"
      >
        <p className="text-sm text-text-secondary">{t('inventory.summary.error')}</p>
        <button
          onClick={() => refetch()}
          className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-surface-hover"
        >
          {t('inventory.summary.retry')}
        </button>
      </div>
    );
  }

  const numberFmt = new Intl.NumberFormat(locale, { useGrouping: true });
  const formatValuation = (value: number) => formatMoney(value, data.valuation.currency);

  const categories = [...data.valuation.categories]
    .filter((category) => category.value > 0)
    .sort((a, b) => b.value - a.value);
  const visibleCategories = categories.slice(0, 4);
  const hiddenCategories = categories.length - visibleCategories.length;
  const totalCategoryValue = categories.reduce((sum, category) => sum + category.value, 0);

  const healthSegments = [
    {
      key: 'healthy',
      label: t('inventory.summary.healthy'),
      count: data.stockHealth.healthy,
      color: '#10b981',
    },
    {
      key: 'low',
      label: t('inventory.summary.low'),
      count: data.stockHealth.low,
      color: '#f59e0b',
    },
    {
      key: 'out',
      label: t('inventory.summary.out'),
      count: data.stockHealth.out,
      color: '#ef4444',
    },
  ];
  const healthBarLabel = healthSegments
    .map(
      (s) =>
        `${s.label}: ${data.totalProducts > 0 ? Math.round((s.count / data.totalProducts) * 100) : 0}%`,
    )
    .join(' · ');
  const healthyPercentage =
    data.totalProducts > 0 ? Math.round((data.stockHealth.healthy / data.totalProducts) * 100) : 0;

  return (
    <div className={kpiGridClassName}>
      <SummaryCard
        title={t('inventory.summary.valueTitle')}
        subtitle={t(
          categories.length === 1
            ? 'inventory.summary.valueSubtitleOne'
            : 'inventory.summary.valueSubtitle',
        ).replace('{count}', String(categories.length))}
        icon={Box}
        headerAside={
          <MoneyValue
            value={data.valuation.totalValue}
            currency={data.valuation.currency}
            valueClassName="text-[22px] font-bold tabular-nums text-white"
            unitClassName="text-sm font-bold text-white"
          />
        }
      >
        {visibleCategories.length === 0 ? (
          <EmptyState text={t('inventory.summary.emptyValuation')} />
        ) : (
          <div className="mt-auto flex min-h-0 flex-1 items-center gap-[12px]">
            <CategoryDonut
              segments={categories.map((category, index) => ({
                value: category.value,
                color: categoryColors[index % categoryColors.length],
              }))}
              total={totalCategoryValue}
            />
            <ul className="grid min-w-0 flex-1 grid-cols-2 gap-[6px]">
              {visibleCategories.map((category, index) => {
                const name = category.name ?? t('inventory.summary.uncategorized');
                const pct =
                  totalCategoryValue > 0 ? (category.value / totalCategoryValue) * 100 : 0;
                const color = categoryColors[index % categoryColors.length];
                return (
                  <li
                    key={category.categoryId ?? 'uncategorized'}
                    className="min-w-0 text-[10px] leading-tight"
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span title={name} className="min-w-0 font-medium text-text-secondary">
                        {name}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-text-primary">
                        {formatValuation(category.value)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div
                        role="img"
                        aria-label={`${name}: ${Math.round(pct)}%`}
                        className="h-[4px] min-w-0 flex-1 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
                      >
                        <AnimatedBar
                          value={pct}
                          className="h-full rounded-full"
                          style={{ backgroundColor: color }}
                        />
                      </div>
                      <span className="w-8 shrink-0 text-right text-[9px] tabular-nums text-text-secondary">
                        {Math.round(pct)}%
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {hiddenCategories > 0 && (
          <p className="mt-1.5 shrink-0 text-right text-[10px] text-text-secondary">
            {t('inventory.summary.moreCategories').replace('{count}', String(hiddenCategories))}
          </p>
        )}
      </SummaryCard>

      <SummaryCard title={t('inventory.summary.healthTitle')} icon={HeartPulse}>
        {data.totalProducts === 0 ? (
          <EmptyState text={t('inventory.summary.emptyProducts')} />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="flex min-w-0 items-baseline gap-2">
                <span className="text-[24px] font-bold tabular-nums tracking-tight text-white">
                  {healthyPercentage}%
                </span>
                <span className="truncate text-base font-normal text-white">
                  {t('inventory.summary.healthy')}
                </span>
              </p>
            </div>
            <div className="mt-auto flex flex-1 flex-col justify-end space-y-[8px] pt-[8px]">
              <div
                role="img"
                aria-label={healthBarLabel}
                className="flex h-[6px] w-full gap-0.5 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
              >
                {healthSegments.map((s) => (
                  <AnimatedBar
                    key={s.key}
                    value={(s.count / data.totalProducts) * 100}
                    className="h-full rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-[8px]">
                {healthSegments.map((s) => (
                  <div key={s.key}>
                    <div className="flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="text-sm font-semibold tabular-nums text-text-primary">
                        {numberFmt.format(s.count)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-secondary" title={s.label}>
                      {s.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </SummaryCard>

      <SummaryCard title={t('inventory.summary.coverTitle')} icon={Calendar}>
        {data.coverage.medianDays === null ? (
          <EmptyState text={t('inventory.summary.emptyCoverage')} />
        ) : (
          <>
            <div>
              <p className="flex items-baseline gap-2">
                <span className="text-[24px] font-bold tabular-nums tracking-tight text-white">
                  {numberFmt.format(data.coverage.medianDays)}
                </span>
                <span className="text-sm font-normal text-text-secondary">
                  {t('inventory.summary.days')}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-text-secondary">
                {t('inventory.summary.medianCaption').replace(
                  '{days}',
                  String(data.coverage.periodDays),
                )}
              </p>
            </div>
            <div className="mt-auto flex flex-1 flex-col justify-end space-y-1 pt-[8px]">
              <div className="h-1 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]">
                <AnimatedBar
                  value={
                    data.totalProducts > 0 ? (data.coverage.over30 / data.totalProducts) * 100 : 0
                  }
                  className="h-full rounded-full"
                  style={{ backgroundColor: '#3b82f6' }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-2 text-text-secondary">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-info" />
                  <span
                    className="min-w-0"
                    title={t('inventory.summary.coverOver30').replace(
                      '{count}',
                      numberFmt.format(data.coverage.over30),
                    )}
                  >
                    {t('inventory.summary.coverOver30').replace(
                      '{count}',
                      numberFmt.format(data.coverage.over30),
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-text-secondary">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-text-muted/50"
                  />
                  <span
                    className="min-w-0"
                    title={t('inventory.summary.coverNoSales').replace(
                      '{count}',
                      numberFmt.format(data.coverage.noSales),
                    )}
                  >
                    {t('inventory.summary.coverNoSales').replace(
                      '{count}',
                      numberFmt.format(data.coverage.noSales),
                    )}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </SummaryCard>
    </div>
  );
}

function SummaryCard({
  title,
  subtitle,
  icon: Icon,
  children,
  headerAside,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  children: ReactNode;
  headerAside?: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-[165px] min-w-0 flex-col overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[rgba(24,24,27,0.6)] p-[16px] lg:h-[165px]"
    >
      <div className="flex shrink-0 items-center gap-[8px]">
        <Icon size={14} aria-hidden="true" className="shrink-0 text-[#a1a1aa]" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold text-[#e4e4e7]" title={title}>
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-[11px] font-normal text-[#a1a1aa]" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        {headerAside && <div className="ml-auto shrink-0">{headerAside}</div>}
      </div>
      <div className="mt-[12px] flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

function MoneyValue({
  value,
  currency,
  valueClassName,
  unitClassName,
}: {
  value: number;
  currency?: string | null;
  valueClassName?: string;
  unitClassName?: string;
}) {
  const code = normalizeCurrency(currency, '');
  const amount = formatNumber(
    value,
    getCurrencyDigits(code),
    code ? getCurrencyLocale(code) : 'en-US',
  );
  const symbol = getCurrencySymbol(code);

  return (
    <span className="inline-flex items-baseline gap-1">
      {symbol && <span className={unitClassName}>{symbol}</span>}
      {symbol && ' '}
      <span className={valueClassName}>{amount}</span>
    </span>
  );
}

function CategoryDonut({
  segments,
  total,
}: {
  segments: Array<{ value: number; color: string }>;
  total: number;
}) {
  let accumulated = 0;
  const slices = segments.map((segment) => {
    const pct = total > 0 ? (segment.value / total) * 100 : 0;
    const slice = { ...segment, pct, offset: accumulated };
    accumulated += pct;
    return slice;
  });

  return (
    <svg
      aria-hidden="true"
      width="96"
      height="96"
      viewBox="0 0 32 32"
      className="h-[72px] w-[72px] shrink-0 lg:h-[96px] lg:w-[96px]"
    >
      <circle cx="16" cy="16" r="10" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
      {slices.map((slice, index) => (
        <circle
          key={`${slice.color}-${index}`}
          cx="16"
          cy="16"
          r="10"
          fill="none"
          stroke={slice.color}
          strokeWidth="4"
          pathLength={100}
          strokeDasharray={`${slice.pct} ${Math.max(0, 100 - slice.pct)}`}
          strokeDashoffset={-slice.offset}
          transform="rotate(-90 16 16)"
        />
      ))}
    </svg>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p className="py-4 text-center text-xs text-text-secondary">{text}</p>;
}
