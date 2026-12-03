import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import { serviceDueLabel, type ServiceDebtSummary } from '../lib/service-debts';
import { CurrencyAmounts } from './CurrencyAmounts';

function SummaryCell({
  label,
  children,
  emphasis = false,
}: {
  label: string;
  children: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div className="min-w-0 bg-surface px-4 py-2.5">
      <div className="text-[11px] font-medium text-text-secondary">
        {label}
      </div>
      <div
        className={`mt-0.5 min-w-0 truncate tabular-nums ${
          emphasis ? 'text-lg font-semibold text-text-primary' : 'text-xs font-medium text-text-primary'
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

  return (
    <div className="grid shrink-0 grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
      <SummaryCell label={t('services.totalDebt')} emphasis>
        <CurrencyAmounts
          amounts={summary.balanceByCurrency}
          fallbackCurrency={baseCurrency}
          locale={locale}
        />
      </SummaryCell>
      <SummaryCell label={t('services.overdueAmount')}>
        <CurrencyAmounts
          amounts={summary.overdueByCurrency}
          fallbackCurrency={baseCurrency}
          locale={locale}
        />
      </SummaryCell>
      <SummaryCell label={t('services.nextCharge')}>
        {next ? (
          <>
            {next.dueDate.slice(0, 10)} · {next.serviceName} ·{' '}
            {formatMoney(next.balance, next.currency, 2, locale)} ·{' '}
            {serviceDueLabel(next.daysUntilDue, t)}
          </>
        ) : (
          t('services.noDueDate')
        )}
      </SummaryCell>
    </div>
  );
}
