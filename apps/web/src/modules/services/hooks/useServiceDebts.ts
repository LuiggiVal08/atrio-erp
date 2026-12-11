import { useMemo } from 'react';

import { useBranches } from '@/modules/inventory/hooks/useBranches';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useServiceBills, useServices } from '../hooks/useServices';
import { buildServiceDebtSummary } from '../lib/service-debts';

export function useServiceDebts() {
  const { t } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const billsQuery = useServiceBills();
  const servicesQuery = useServices();
  const branchesQuery = useBranches();
  const companyLabel = t('services.companyWide');
  const now = useMemo(() => new Date(), []);

  const summary = useMemo(
    () =>
      buildServiceDebtSummary(
        billsQuery.data ?? [],
        servicesQuery.data ?? [],
        (branchesQuery.data ?? []).map((branch) => ({ id: branch.id, name: branch.name })),
        now,
        baseCurrency,
        companyLabel,
      ),
    [billsQuery.data, servicesQuery.data, branchesQuery.data, now, baseCurrency, companyLabel],
  );

  const branchOptions = useMemo(
    () => [
      { value: '', label: t('services.allBranches') },
      ...(branchesQuery.data ?? []).map((branch) => ({ value: branch.id, label: branch.name })),
      { value: 'company', label: companyLabel },
    ],
    [branchesQuery.data, t, companyLabel],
  );

  const refresh = () => {
    void billsQuery.refetch();
    void servicesQuery.refetch();
    void branchesQuery.refetch();
  };

  return {
    summary,
    branchOptions,
    baseCurrency,
    billsQuery,
    servicesQuery,
    branchesQuery,
    refresh,
    isPending: billsQuery.isPending || servicesQuery.isPending,
    isFetching: billsQuery.isFetching || servicesQuery.isFetching,
    isError: billsQuery.isError || servicesQuery.isError,
    error: billsQuery.error ?? servicesQuery.error,
  };
}
