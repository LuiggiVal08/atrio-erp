import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { StatusPill } from '@/core/components/StatusPill';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import type { ServiceItem } from '../hooks/useServices';

export function ServiceCatalogTable({
  services,
  locale,
}: {
  services: ServiceItem[];
  locale: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const columns = useMemo<GridColumn<ServiceItem>[]>(
    () => [
      {
        key: 'name',
        label: t('services.service'),
        minWidth: 200,
        render: (_value, service) => (
          <span
            className="block min-w-0 truncate text-[13px] font-semibold text-text-primary"
            title={service.name}
          >
            {service.name}
          </span>
        ),
      },
      {
        key: 'branchName',
        label: t('services.branch'),
        minWidth: 160,
        render: (_value, service) => {
          const label = service.branchName ?? t('services.companyWide');
          return (
            <span className="block min-w-0 truncate text-[13px] text-text-secondary" title={label}>
              {label}
            </span>
          );
        },
      },
      {
        key: 'periodicity',
        label: t('services.periodicity'),
        width: 140,
        render: (_value, service) => (
          <span className="text-[13px] text-text-secondary">
            {service.periodicity ? t(`services.periodicityValues.${service.periodicity}`) : '-'}
          </span>
        ),
      },
      {
        key: 'defaultAmount',
        label: t('services.defaultAmount'),
        width: 160,
        align: 'right',
        render: (_value, service) => (
          <span className="text-[13px] font-semibold tabular-nums text-text-primary">
            {formatMoney(service.defaultAmount, service.currency, 2, locale)}
          </span>
        ),
      },
      {
        key: 'isActive',
        label: t('services.status'),
        width: 110,
        render: (_value, service) => (
          <StatusPill tone={service.isActive ? 'success' : 'neutral'} dot>
            {t(service.isActive ? 'services.active' : 'services.inactive')}
          </StatusPill>
        ),
      },
    ],
    [locale, t],
  );

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <VirtualGrid
        data={services}
        columns={columns}
        scrollable={false}
        virtualized={false}
        onRowClick={(service) => navigate(`/services/bills?service=${service.id}`)}
        emptyMessage={t('services.emptyServices')}
        emptyActionLabel={t('services.newService')}
        emptyAction={() => navigate('/services/catalog?focus=service')}
      />
    </div>
  );
}
