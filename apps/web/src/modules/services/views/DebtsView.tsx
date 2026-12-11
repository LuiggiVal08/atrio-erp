import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { EmptyState } from '@/core/components/EmptyState';
import { ListPage } from '@/core/components/ListPage';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { BranchDebtSection } from '../components/BranchDebtSection';
import { DebtSummaryCards } from '../components/DebtSummaryCards';
import { CatalogButton, NewBillButton, QuickPayButton } from '../components/NavigationButtons';
import { useServiceDebts } from '../hooks/useServiceDebts';

const FIELD_CLASS =
  'rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none';

export function DebtsView() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const { summary, branchOptions, baseCurrency, isPending, isFetching, isError, error, refresh } =
    useServiceDebts();

  const groups = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase(locale || undefined);
    return summary.groups.filter((group) => {
      if (branchFilter === 'company' && group.branchId !== null) return false;
      if (branchFilter && branchFilter !== 'company' && group.branchId !== branchFilter)
        return false;
      if (!normalizedSearch) return true;
      return group.rows.some((row) =>
        row.serviceName.toLocaleLowerCase(locale || undefined).includes(normalizedSearch),
      );
    });
  }, [summary.groups, search, branchFilter, locale]);

  if (isPending && summary.billCount === 0) {
    return <ModuleSkeleton moduleName={t('services.overview')} />;
  }

  if (isError && summary.billCount === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert error={error} onRetry={refresh} retrying={isFetching} />
      </div>
    );
  }

  return (
    <ListPage
      title={t('services.overview')}
      subtitle={t('services.overviewHint')}
      onRefresh={refresh}
      refreshing={isFetching}
      contentPadding={false}
      contentClassName="gap-4 overflow-y-auto p-6"
      actions={
        <>
          <CatalogButton />
          <QuickPayButton />
          <NewBillButton />
        </>
      }
      toolbar={
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-6 py-2">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('services.searchService')}
            aria-label={t('services.searchService')}
            className={`${FIELD_CLASS} w-full sm:w-64`}
          />
          <select
            value={branchFilter}
            onChange={(event) => setBranchFilter(event.target.value)}
            aria-label={t('services.branch')}
            className={`${FIELD_CLASS} max-w-[14rem]`}
          >
            {branchOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="ml-auto text-[11px] text-text-secondary">
            {summary.serviceCount} {t('services.servicesWithDebt')} · {summary.groups.length}{' '}
            {t('services.branchesWithDebt')}
          </span>
        </div>
      }
    >
      <DebtSummaryCards summary={summary} baseCurrency={baseCurrency} locale={locale} />

      {isError && (
        <ReadErrorAlert
          error={error}
          onRetry={refresh}
          retrying={isFetching}
          className="shrink-0"
        />
      )}

      {summary.billCount === 0 ? (
        <div className="flex min-h-[280px] flex-1 items-center justify-center rounded-xl border border-border bg-surface">
          <EmptyState
            message={t('services.noDebt')}
            actionLabel={t('services.catalog')}
            onAction={() => navigate('/services/catalog')}
          />
        </div>
      ) : groups.length === 0 ? (
        <div className="flex min-h-[240px] flex-1 items-center justify-center rounded-xl border border-border bg-surface">
          <EmptyState message={t('services.emptyBills')} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <BranchDebtSection
              key={group.branchId ?? 'company'}
              group={group}
              baseCurrency={baseCurrency}
              locale={locale}
            />
          ))}
        </div>
      )}
    </ListPage>
  );
}
