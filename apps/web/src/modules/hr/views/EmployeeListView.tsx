import { ChevronDown, ChevronUp, ChevronsUpDown, Plus, RotateCw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ListPagination } from '@/core/components/ListPagination';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { StatusPill } from '@/core/components/StatusPill';
import { useTenantStore } from '@/core/tenant/store';
import { useEmployees, useDeleteEmployee } from '@/modules/hr/hooks/useEmployees';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

type SortKey = 'name' | 'identityDoc' | 'department' | 'position' | 'baseSalary' | 'status';

export function EmployeeListView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const baseCurrency = useBaseCurrency();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: employees = [], isLoading, isError, error, refetch, isFetching } = useEmployees();
  const deleteEmployee = useDeleteEmployee();
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...employees].sort((a, b) => {
      const av = sortKey === 'name' ? `${a.firstName} ${a.lastName}`.trim() : (a as any)[sortKey];
      const bv = sortKey === 'name' ? `${b.firstName} ${b.lastName}`.trim() : (b as any)[sortKey];
      return dir * compareSortValues(av, bv);
    });
  }, [employees, sortKey, sortDir]);

  const pagination = usePagination(sorted, { resetKey: `${sortKey}|${sortDir}` });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col)
      return <ChevronsUpDown size={12} className="text-text-secondary" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ChevronUp size={12} className="text-accent" aria-hidden="true" />
    ) : (
      <ChevronDown size={12} className="text-accent" aria-hidden="true" />
    );
  };

  if (isLoading) {
    return <ModuleSkeleton moduleName={t('hr.employees')} />;
  }
  if (isError && employees.length === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert error={error} onRetry={() => void refetch()} retrying={isFetching} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('hr.employees')}</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label={t('common.refresh')}
            title={t('common.refresh')}
            className="rounded-lg border border-border p-1.5 text-text-secondary transition-colors hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCw size={14} aria-hidden="true" className={isFetching ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => navigate('/employees/new')}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-on-accent hover:bg-accent-hover"
          >
            <Plus size={14} className="inline mr-1" />
            {t('hr.employee.create')}
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-semibold text-text-secondary">
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.name')}</span>
                    <SortIcon col="name" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'identityDoc'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('identityDoc')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.identityDoc')}</span>
                    <SortIcon col="identityDoc" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'department'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('department')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.department')}</span>
                    <SortIcon col="department" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'position'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('position')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.position')}</span>
                    <SortIcon col="position" />
                  </button>
                </th>
                <th
                  className="px-4 py-3 text-right"
                  aria-sort={
                    sortKey === 'baseSalary'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('baseSalary')}
                    className="ml-auto inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.baseSalary')}</span>
                    <SortIcon col="baseSalary" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('hr.employee.status')}</span>
                    <SortIcon col="status" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {pagination.total === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-text-secondary">
                    {t('hr.employee.empty')}
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((emp) => (
                  <tr
                    key={emp.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="max-w-[16rem] px-4 py-3">
                      <button
                        type="button"
                        aria-label={`${emp.firstName} ${emp.lastName}`}
                        className="flex min-w-0 items-center gap-2 text-left"
                        onClick={() => navigate(`/employees/${emp.id}`)}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-bold text-accent">
                          {emp.firstName.charAt(0)}
                          {emp.lastName.charAt(0)}
                        </span>
                        <span
                          className="truncate text-text-primary"
                          title={`${emp.firstName} ${emp.lastName}`}
                        >
                          {emp.firstName} {emp.lastName}
                        </span>
                      </button>
                    </td>
                    <td className="max-w-[10rem] px-4 py-3 font-mono text-xs text-text-secondary">
                      <span className="block truncate" title={emp.identityDoc}>
                        {emp.identityDoc}
                      </span>
                    </td>
                    <td className="max-w-[12rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate" title={emp.department}>
                        {emp.department}
                      </span>
                    </td>
                    <td className="max-w-[12rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate" title={emp.position}>
                        {emp.position}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-text-primary">
                      {formatMoney(Number(emp.baseSalary), baseCurrency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={emp.status === 'active' ? 'success' : 'neutral'} dot>
                        {emp.status === 'active'
                          ? t('hr.employee.active')
                          : t('hr.employee.inactive')}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          if (confirm(t('hr.employee.confirmDelete'))) {
                            deleteEmployee.mutate({ tenantId: tenantId!, id: emp.id });
                          }
                        }}
                        disabled={deleteEmployee.isPending}
                        className="rounded p-1 text-error transition-colors hover:bg-error/10 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-3">
          <ListPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      </div>
    </div>
  );
}
