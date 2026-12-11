import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { serviceDueLabel, type ServiceDebtGroup, type ServiceDebtRow } from '../lib/service-debts';
import { CurrencyAmounts } from './CurrencyAmounts';
import { BillsButton } from './NavigationButtons';
import { ServiceStatusPill } from './ServiceStatusPill';

export function BranchDebtSection({
  group,
  baseCurrency,
  locale,
}: {
  group: ServiceDebtGroup;
  baseCurrency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const columns = useMemo<GridColumn<ServiceDebtRow>[]>(
    () => [
      {
        key: 'serviceName',
        label: t('services.service'),
        minWidth: 220,
        render: (_value, row) => (
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-text-primary">
              {row.serviceName}
            </p>
            <p className="text-[11px] text-text-secondary">
              {row.periodicity ? t(`services.periodicityValues.${row.periodicity}`) : '-'} ·{' '}
              {row.billCount} {t('services.billCount')}
            </p>
          </div>
        ),
      },
      {
        key: 'nextDueDate',
        label: t('services.nextDue'),
        width: 160,
        render: (_value, row) => (
          <div>
            <p className="text-[13px] text-text-primary">{row.nextDueDate?.slice(0, 10) ?? '-'}</p>
            <p className="text-[11px] text-text-secondary">
              {serviceDueLabel(row.daysUntilDue, t)}
            </p>
          </div>
        ),
      },
      {
        key: 'balanceByCurrency',
        label: t('services.remaining'),
        width: 170,
        align: 'right',
        render: (_value, row) => (
          <div className="text-right">
            <p className="text-[13px] font-semibold text-text-primary">
              <CurrencyAmounts
                amounts={row.balanceByCurrency}
                fallbackCurrency={baseCurrency}
                locale={locale}
                className="text-text-primary"
              />
            </p>
            <p className="text-[11px] text-text-secondary">{t('services.amountLeft')}</p>
          </div>
        ),
      },
      {
        key: 'status',
        label: t('services.status'),
        width: 110,
        render: (_value, row) => <ServiceStatusPill status={row.status} />,
      },
      {
        key: 'actions',
        label: '',
        width: 190,
        align: 'right',
        render: (_value, row) => (
          <div className="flex items-center justify-end gap-1">
            <BillsButton serviceId={row.serviceId} />
            <Link
              to={`/services/bills?bill=${row.firstBillId}`}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
            >
              {t('services.pay')}
            </Link>
          </div>
        ),
      },
    ],
    [baseCurrency, locale, t],
  );

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2">
        <h2 className="truncate text-[11px] font-semibold text-text-secondary">
          {group.branchName}
        </h2>
        <span className="text-sm font-semibold tabular-nums text-text-primary">
          <CurrencyAmounts
            amounts={group.balanceByCurrency}
            fallbackCurrency={baseCurrency}
            locale={locale}
            className="text-text-primary"
          />
        </span>
      </div>
      <VirtualGrid
        data={group.rows}
        columns={columns}
        rowHeight={64}
        scrollable={false}
        virtualized={false}
        onRowClick={(row) => navigate(`/services/bills?service=${row.serviceId}`)}
        emptyMessage={t('services.emptyBills')}
      />
    </section>
  );
}
