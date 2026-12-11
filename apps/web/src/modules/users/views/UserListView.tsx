import { ChevronDown, ChevronUp, ChevronsUpDown, RotateCw, Trash2 } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ListPagination } from '@/core/components/ListPagination';
import { StatusPill } from '@/core/components/StatusPill';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { Avatar } from '@/shared/ui/Avatar';

import { useUsers, useDeleteUser } from '../hooks/useUsers';

type SortKey = 'name' | 'email' | 'roles' | 'status' | 'lastLoginAt';

export function UserListView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: users = [], isLoading, refetch, isFetching } = useUsers();
  const deleteUser = useDeleteUser();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const displayed = useMemo(() => {
    const base = deferredSearch
      ? users.filter(
          (u) =>
            u.name.toLowerCase().includes(deferredSearch.toLowerCase()) ||
            u.email.toLowerCase().includes(deferredSearch.toLowerCase()),
        )
      : users;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      const av =
        sortKey === 'roles'
          ? (a.roles?.map((r: any) => r.role?.name).join(', ') ?? '')
          : (a as any)[sortKey];
      const bv =
        sortKey === 'roles'
          ? (b.roles?.map((r: any) => r.role?.name).join(', ') ?? '')
          : (b as any)[sortKey];
      return dir * compareSortValues(av, bv);
    });
  }, [users, deferredSearch, sortKey, sortDir]);
  const pagination = usePagination(displayed, { resetKey: `${search}|${sortKey}|${sortDir}` });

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
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('users.title')}</h1>
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common.search')}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none"
          />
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
            onClick={() => navigate('/users/new')}
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-on-accent hover:bg-accent-hover"
          >
            {t('users.create')}
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[820px] text-left text-sm">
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
                    <span>{t('users.name')}</span>
                    <SortIcon col="name" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'email' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('email')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('users.email')}</span>
                    <SortIcon col="email" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'roles' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('roles')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('users.roles')}</span>
                    <SortIcon col="roles" />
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
                    <span>{t('users.status')}</span>
                    <SortIcon col="status" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortKey === 'lastLoginAt'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('lastLoginAt')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('users.lastLogin')}</span>
                    <SortIcon col="lastLoginAt" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {pagination.total === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-secondary">
                    {t('users.noUsers')}
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((user) => (
                  <tr
                    key={user.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="max-w-[14rem] px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar name={user.name || user.email} imageUrl={user.imageUrl} size={32} />
                        <span className="truncate text-text-primary" title={user.name}>
                          {user.name}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-[16rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate" title={user.email}>
                        {user.email}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {user.roles?.length > 0 ? (
                          user.roles.map((ur) => (
                            <StatusPill key={ur.role.id} tone="accent">
                              {ur.role.name}
                            </StatusPill>
                          ))
                        ) : (
                          <span className="text-xs text-text-secondary">-</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={user.status === 'active' ? 'success' : 'neutral'} dot>
                        {user.status === 'active' ? t('users.active') : t('users.inactive')}
                      </StatusPill>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-text-secondary">
                      {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          if (confirm(t('users.confirmDelete'))) {
                            deleteUser.mutate(user.id);
                          }
                        }}
                        disabled={deleteUser.isPending}
                        className="rounded p-1 text-error transition-colors hover:bg-error/10 disabled:opacity-50"
                        title={t('common.delete')}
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
