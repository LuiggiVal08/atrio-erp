import { AlertTriangle, CalendarClock, Wallet } from 'lucide-react';

import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import { serviceDueLabel, type ServiceDebtSummary } from '../lib/service-debts';
import { CurrencyAmounts } from './CurrencyAmounts';

function SummaryCell({
  label,
  children,
  featured = false,
  tone = 'default',
  icon: Icon,
}: {
  label: string;
  children: React.ReactNode;
  featured?: boolean;
  tone?: 'default' | 'warning';
  icon: React.ComponentType<{
    size?: number;
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }>;
}) {
  const iconTone =
    tone === 'warning'
      ? 'bg-warning/10 text-warning'
      : featured
        ? 'bg-accent-secondary-alpha text-accent-secondary'
        : 'bg-surface-hover text-text-secondary';
  return (
    <div
      className={`min-w-0 px-4 py-3 ${
        featured ? 'bg-featured ring-1 ring-inset ring-featured-border' : 'bg-surface'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`min-w-0 truncate text-[11px] font-medium uppercase tracking-wide ${featured ? 'text-accent-secondary' : 'text-text-secondary'}`}
        >
          {label}
        </span>
        <span className={`shrink-0 rounded-lg p-1.5 ${iconTone}`}>
          <Icon size={14} aria-hidden={true} />
        </span>
      </div>
      <div
        className={`mt-2 min-w-0 truncate tabular-nums ${
          featured
            ? 'text-xl font-bold text-text-primary'
            : 'text-sm font-semibold text-text-primary'
        }`}
        title={typeof children === 'string' ? children : undefined}
      >
        {children}
      </div>
    </div>
  );
}

export function DebtSummaryCards({
  summary,
  baseCurrency,
  locale,
}: {
  summary: ServiceDebtSummary;
  baseCurrency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const next = summary.nextBill;
  const total = summary.balanceByCurrency.reduce((sum, amount) => sum + amount.amount, 0);
  const overdue = summary.overdueByCurrency.reduce((sum, amount) => sum + amount.amount, 0);
  const overdueShare = total > 0 ? Math.min(100, (overdue / total) * 100) : 0;
  const nextText = next
    ? `${next.dueDate.slice(0, 10)} · ${next.serviceName} · ${formatMoney(next.balance, next.currency, 2, locale)} · ${serviceDueLabel(next.daysUntilDue, t)}`
    : t('services.noDueDate');

  return (
    <div className="grid shrink-0 grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
      <SummaryCell label={t('services.totalDebt')} featured icon={Wallet}>
        <CurrencyAmounts
          amounts={summary.balanceByCurrency}
          fallbackCurrency={baseCurrency}
          locale={locale}
        />
      </SummaryCell>
      <SummaryCell label={t('services.overdueAmount')} tone="warning" icon={AlertTriangle}>
        <div className="min-w-0">
          <CurrencyAmounts
            amounts={summary.overdueByCurrency}
            fallbackCurrency={baseCurrency}
            locale={locale}
            className={overdue > 0 ? 'text-warning' : undefined}
          />
          <div className="mt-2 flex items-center gap-2">
            <div
              role="img"
              aria-label={`${t('services.overdueAmount')}: ${Math.round(overdueShare)}%`}
              className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-hover"
            >
              <div
                className="h-full rounded-full bg-warning"
                style={{ width: `${overdueShare}%` }}
              />
            </div>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-text-secondary">
              {Math.round(overdueShare)}%
            </span>
          </div>
        </div>
      </SummaryCell>
      <SummaryCell label={t('services.nextCharge')} icon={CalendarClock}>
        <span className="block min-w-0 truncate" title={nextText}>
          {nextText}
        </span>
      </SummaryCell>
    </div>
  );
}
