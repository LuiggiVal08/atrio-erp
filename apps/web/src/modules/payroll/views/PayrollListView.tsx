import { useForm, useStore } from '@tanstack/react-form';
import { CalendarDays, ChevronDown, ChevronUp, ChevronsUpDown, Plus, RotateCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ListPagination } from '@/core/components/ListPagination';
import {
  applyServerErrors,
  resolveServerErrorMessage,
  clearServerErrors,
  FormInput,
  FormSelect,
} from '@/shared/form';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  payrollPeriodFormSchema,
  type PayrollPeriodFormValues,
} from '@/shared/validation/payroll-period';

import { usePayrolls, useCreatePeriod, usePayrollEmployees } from '../hooks/usePayrolls';

const STATUS_COLORS: Record<string, string> = {
  OPEN: 'bg-warning/10 text-warning',
  CALCULATING: 'bg-info/10 text-info',
  LOCKED: 'bg-accent-alpha text-accent',
  PAID: 'bg-success/10 text-success',
  CLOSED: 'bg-surface-hover text-text-secondary',
};

const defaultValues: PayrollPeriodFormValues = {
  startDate: '',
  endDate: '',
  frequency: 'MONTHLY',
};

export function PayrollListView({ mode = 'process' }: { mode?: 'process' | 'history' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: periods = [], isLoading, isError, refetch, isFetching } = usePayrolls();
  const employeesQuery = usePayrollEmployees();
  const employees = employeesQuery.data ?? [];
  const createPeriod = useCreatePeriod();
  const [showCreate, setShowCreate] = useState(false);
  const [serverError, setServerError] = useState('');

  const form = useForm({
    defaultValues,
    validators: { onSubmit: payrollPeriodFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await createPeriod.mutateAsync({
          startDate: value.startDate,
          endDate: value.endDate,
          frequency: value.frequency,
        });
        form.reset();
        setShowCreate(false);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const startDate = useStore(form.store, (state) => state.values.startDate);
  const endDate = useStore(form.store, (state) => state.values.endDate);

  const toggleCreate = () => {
    clearServerErrors(form);
    setServerError('');
    setShowCreate((visible) => !visible);
  };

  type SortKey = 'period' | 'status' | 'notes';
  const [sortKey, setSortKey] = useState<SortKey>('period');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const visiblePeriods = useMemo(() => {
    const base = periods.filter((period) =>
      mode === 'history'
        ? period.status === 'PAID' || period.status === 'CLOSED'
        : period.status !== 'PAID' && period.status !== 'CLOSED',
    );
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      const av =
        sortKey === 'period' ? a.startDate : sortKey === 'notes' ? (a.notes ?? '') : a.status;
      const bv =
        sortKey === 'period' ? b.startDate : sortKey === 'notes' ? (b.notes ?? '') : b.status;
      return dir * compareSortValues(av, bv);
    });
  }, [periods, mode, sortKey, sortDir]);
  const pagination = usePagination(visiblePeriods, { resetKey: `${mode}|${sortKey}|${sortDir}` });
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'period' ? 'desc' : 'asc');
    }
  };
  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey !== col ? (
      <ChevronsUpDown size={12} className="text-text-secondary" aria-hidden="true" />
    ) : sortDir === 'asc' ? (
      <ChevronUp size={12} className="text-accent" aria-hidden="true" />
    ) : (
      <ChevronDown size={12} className="text-accent" aria-hidden="true" />
    );

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        {t('common.loading')}
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="p-6 text-sm text-error">
        {t('payroll.loadError')}
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="ml-2 underline underline-offset-2 disabled:opacity-50"
        >
          {t('payroll.retry')}
        </button>
      </div>
    );
  }

  const activeEmployeeCount = employees.length;
  const reviewPeriodCount = periods.filter(
    (period) =>
      period.status === 'OPEN' || period.status === 'CALCULATING' || period.status === 'LOCKED',
  ).length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h2 className="text-lg font-bold text-text-primary">
          {mode === 'history' ? t('payroll.historyTitle') : t('payroll.processTitle')}
        </h2>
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
          {mode === 'process' && (
            <button
              onClick={toggleCreate}
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Plus size={14} className="inline mr-1" />
              {t('payroll.createPeriod')}
            </button>
          )}
        </div>
      </div>

      {mode === 'process' && (
        <dl className="grid shrink-0 grid-cols-2 divide-x divide-border border-b border-border bg-surface/40 px-6 py-3 sm:grid-cols-3">
          <div className="pr-4">
            <dt className="text-[11px] text-text-secondary">{t('payroll.activeEmployees')}</dt>
            <dd className="mt-1 font-mono text-sm text-text-primary">
              {employeesQuery.isError ? t('payroll.employeeCountUnavailable') : activeEmployeeCount}
            </dd>
          </div>
          <div className="px-4">
            <dt className="text-[11px] text-text-secondary">{t('payroll.periodsToReview')}</dt>
            <dd className="mt-1 font-mono text-sm text-text-primary">{reviewPeriodCount}</dd>
          </div>
          <div className="hidden pl-4 sm:block">
            <dt className="text-[11px] text-text-secondary">{t('payroll.calculationScope')}</dt>
            <dd className="mt-1 text-xs text-text-primary">{t('payroll.calculationAvailable')}</dd>
          </div>
        </dl>
      )}

      {mode === 'process' && showCreate && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="border-b border-border bg-surface/50 px-6 py-4"
        >
          <div className="grid max-w-4xl grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
            <FormInput form={form} name="startDate" type="date" label={t('payroll.startDate')} />
            <FormInput
              form={form}
              name="endDate"
              type="date"
              label={t('payroll.endDate')}
              min={startDate || undefined}
            />
            <FormSelect
              form={form}
              name="frequency"
              label={t('payroll.frequency')}
              options={(['WEEKLY', 'BIWEEKLY', 'SEMI_MONTHLY', 'MONTHLY', 'CUSTOM'] as const).map(
                (value) => ({
                  value,
                  label: t(`payroll.frequencies.${value}`),
                }),
              )}
            />
            <button
              type="submit"
              disabled={!startDate || !endDate || createPeriod.isPending}
              className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
            >
              {t('common.save')}
            </button>
          </div>
          {serverError && (
            <p role="alert" className="mt-3 text-xs text-error">
              {serverError}
            </p>
          )}
        </form>
      )}

      <div className="flex-1 overflow-auto p-6">
        <div className="rounded-xl border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-semibold text-text-secondary">
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'period' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('period')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('payroll.period')}</span>
                    <SortIcon col="period" />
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
                    <span>{t('payroll.status')}</span>
                    <SortIcon col="status" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'notes' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('notes')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('payroll.notes')}</span>
                    <SortIcon col="notes" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {pagination.total === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-text-secondary">
                    {mode === 'history' ? t('payroll.noHistory') : t('payroll.noPeriods')}
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((p) => (
                  <tr
                    key={p.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover cursor-pointer"
                    onClick={() => navigate(`/employees/process/${p.id}`)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <CalendarDays size={16} className="text-accent shrink-0" />
                        <span className="text-text-primary">
                          {new Date(p.startDate).toLocaleDateString()} -{' '}
                          {new Date(p.endDate).toLocaleDateString()}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-medium ${STATUS_COLORS[p.status] || ''}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary truncate max-w-[200px]">
                      {p.notes || '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {p.status !== 'CLOSED' && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/employees/process/${p.id}`);
                            }}
                            className="rounded-lg border border-border px-2.5 py-1 text-[10px] font-medium text-text-secondary hover:bg-surface-hover disabled:opacity-50"
                          >
                            {t('payroll.review')}
                          </button>
                        )}
                        {p.status === 'CLOSED' && (
                          <span className="text-[10px] text-text-muted italic">-</span>
                        )}
                      </div>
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
