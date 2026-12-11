import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import type { ServiceBill } from '../hooks/useServices';
import { ServiceStatusPill } from './ServiceStatusPill';

export function BillsTable({
  bills,
  selectedId,
  onSelect,
  locale,
}: {
  bills: ServiceBill[];
  selectedId: string | null;
  onSelect: (bill: ServiceBill) => void;
  locale: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const columns = useMemo<GridColumn<ServiceBill>[]>(
    () => [
      {
        key: 'serviceName',
        label: t('services.service'),
        minWidth: 180,
        render: (_value, bill) => (
          <div className="min-w-0">
            <p
              className="truncate text-[13px] font-semibold text-text-primary"
              title={bill.serviceName}
            >
              {bill.serviceName}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-text-secondary">{bill.period}</p>
          </div>
        ),
      },
      {
        key: 'branchName',
        label: t('services.branch'),
        minWidth: 150,
        render: (_value, bill) => {
          const label = bill.branchName ?? t('services.companyWide');
          return (
            <span className="block min-w-0 truncate text-[13px] text-text-secondary" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        key: 'dueDate',
        label: t('services.dueDate'),
        width: 130,
        render: (_value, bill) => (
          <span className="text-[13px] text-text-secondary">
            {bill.dueDate?.slice(0, 10) ?? '-'}
          </span>
        ),
      },
      {
        key: 'balance',
        label: t('services.amount'),
        width: 150,
        align: 'right',
        render: (_value, bill) => (
          <span className="text-[13px] font-semibold tabular-nums text-text-primary">
            {formatMoney(bill.balance, bill.currency, 2, locale)}
          </span>
        ),
      },
      {
        key: 'effectiveStatus',
        label: t('services.status'),
        width: 110,
        render: (_value, bill) => <ServiceStatusPill status={bill.effectiveStatus} />,
      },
      {
        key: 'actions',
        label: '',
        width: 90,
        align: 'right',
        render: (_value, bill) => (
          <button
            type="button"
            disabled={bill.balance <= 0}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(bill);
            }}
            className="rounded-lg border border-border px-3 py-1 text-xs font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('services.pay')}
          </button>
        ),
      },
    ],
    [locale, onSelect, t],
  );

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <VirtualGrid
        data={bills}
        columns={columns}
        rowHeight={56}
        scrollable={false}
        virtualized={false}
        onRowClick={onSelect}
        getRowClassName={(bill) => (bill.id === selectedId ? 'bg-surface-hover' : '')}
        emptyMessage={t('services.emptyBills')}
        emptyActionLabel={t('services.newBill')}
        emptyAction={() => navigate('/services/catalog?focus=bill')}
      />
    </div>
  );
}
