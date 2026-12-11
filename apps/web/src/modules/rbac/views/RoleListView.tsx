import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Pencil,
  Trash2,
  Shield,
  RotateCw,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ListPagination } from '@/core/components/ListPagination';
import { StatusPill } from '@/core/components/StatusPill';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useRoles, useDeleteRole } from '../hooks/useRoles';

type SortKey = 'name' | 'description' | 'permissions';

export function RoleListView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: roles = [], isLoading, refetch, isFetching } = useRoles();
  const deleteRole = useDeleteRole();
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...roles].sort((a, b) => {
      const av = sortKey === 'permissions' ? (a.permissions?.length ?? 0) : (a as any)[sortKey];
      const bv = sortKey === 'permissions' ? (b.permissions?.length ?? 0) : (b as any)[sortKey];
      return dir * compareSortValues(av, bv);
    });
  }, [roles, sortKey, sortDir]);
  const pagination = usePagination(sorted, { resetKey: `${sortKey}|${sortDir}` });
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('rbac.roles')}</h1>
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
            onClick={() => navigate('/rbac/new')}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-on-accent hover:bg-accent-hover"
          >
            {t('rbac.role.create')}
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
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
                    <span>{t('rbac.role.name')}</span>
                    <SortIcon col="name" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'description'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('description')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('rbac.role.description')}</span>
                    <SortIcon col="description" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'permissions'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('permissions')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('rbac.permissions')}</span>
                    <SortIcon col="permissions" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {pagination.total === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-text-secondary">
                    {t('rbac.role.noRoles')}
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((role) => (
                  <tr
                    key={role.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="max-w-[16rem] px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Shield size={16} className="shrink-0 text-accent" />
                        <span className="truncate text-text-primary" title={role.name}>
                          {role.name}
                        </span>
                        {role.isSystem && (
                          <StatusPill tone="accent">{t('rbac.role.isSystem')}</StatusPill>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[20rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate" title={role.description || undefined}>
                        {role.description || '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs tabular-nums text-text-secondary">
                        {role.permissions?.length ?? 0}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => navigate(`/rbac/${role.id}/edit`)}
                          className="rounded p-1 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                          title={t('common.edit')}
                        >
                          <Pencil size={16} />
                        </button>
                        {!role.isSystem && (
                          <button
                            onClick={() => {
                              if (confirm(t('rbac.role.confirmDelete'))) {
                                deleteRole.mutate(role.id);
                              }
                            }}
                            disabled={deleteRole.isPending}
                            className="rounded p-1 text-error transition-colors hover:bg-error/10 disabled:opacity-50"
                            title={t('common.delete')}
                          >
                            <Trash2 size={16} />
                          </button>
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
