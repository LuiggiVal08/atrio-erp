import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { Tabs } from '@/core/components/Tabs';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { ActionBadge, KindBadge, SeverityBadge, StatusBadge } from '../components/AuditBadges';
import { NetworkCell, PrimarySecondary, TimestampCell, shortId } from '../components/AuditCells';
import { AuditDetailDrawer } from '../components/AuditDetailDrawer';
import {
  useActivityFeed,
  useAuditLogs,
  useLoginHistory,
  useSystemEvents,
} from '../hooks/useAuditData';
import type {
  ActivityItem,
  AuditFilters,
  AuditLogItem,
  AuditQueryParams,
  AuditTab,
  DetailItem,
  LoginHistoryItem,
  SystemEventItem,
} from '../types';

const TABS: AuditTab[] = ['logs', 'activity', 'logins', 'events'];

const FIELD_CLASS =
  'rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none';

function asTab(value: string | null): AuditTab {
  return TABS.includes(value as AuditTab) ? (value as AuditTab) : 'logs';
}

interface AuditGridProps<T extends Record<string, any>> {
  items: T[];
  columns: GridColumn<T>[];
  loading: boolean;
  onRowClick: (row: T) => void;
  emptyMessage: string;
  getRowClassName?: (row: T) => string;
}

function AuditGrid<T extends Record<string, any>>({
  items,
  columns,
  loading,
  onRowClick,
  emptyMessage,
  getRowClassName,
}: AuditGridProps<T>) {
  return (
    <VirtualGrid
      data={items}
      columns={columns}
      loading={loading}
      emptyMessage={emptyMessage}
      onRowClick={onRowClick}
      getRowClassName={getRowClassName}
      rowHeight={56}
    />
  );
}

export function SystemAuditLogsView() {
  const { t, locale } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<AuditTab>(() => asTab(searchParams.get('tab')));
  const [filters, setFilters] = useState<AuditFilters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState<DetailItem | null>(null);

  const deferredFilters = useDeferredValue(filters);
  const params: AuditQueryParams = {
    ...deferredFilters,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  };

  const logsQuery = useAuditLogs(params, tab === 'logs');
  const activityQuery = useActivityFeed(params, tab === 'activity');
  const loginsQuery = useLoginHistory(params, tab === 'logins');
  const eventsQuery = useSystemEvents(params, tab === 'events');

  const activeQuery = (
    tab === 'logs'
      ? logsQuery
      : tab === 'activity'
        ? activityQuery
        : tab === 'logins'
          ? loginsQuery
          : eventsQuery
  ) as {
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
    refetch: () => Promise<unknown>;
  };

  const updateFilter = (patch: Partial<AuditFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
    setPage(1);
  };

  const changeTab = (next: AuditTab) => {
    if (next === tab) return;
    setTab(next);
    setFilters({});
    setPage(1);
    setSelected(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  const hasFilters = Object.values(filters).some(Boolean);
  const items =
    tab === 'logs'
      ? (logsQuery.data?.items ?? [])
      : tab === 'activity'
        ? (activityQuery.data?.items ?? [])
        : tab === 'logins'
          ? (loginsQuery.data?.items ?? [])
          : (eventsQuery.data?.items ?? []);
  const total = activeQuery.isError
    ? 0
    : tab === 'logs'
      ? (logsQuery.data?.total ?? 0)
      : tab === 'activity'
        ? (activityQuery.data?.total ?? 0)
        : tab === 'logins'
          ? (loginsQuery.data?.total ?? 0)
          : (eventsQuery.data?.total ?? 0);

  const timestampColumn = <T extends { createdAt: string }>(): GridColumn<T> => ({
    key: 'createdAt',
    label: t('audit.table.timestamp'),
    width: 150,
    render: (value) => <TimestampCell value={String(value)} locale={locale} />,
  });

  const logColumns: GridColumn<AuditLogItem>[] = [
    timestampColumn<AuditLogItem>(),
    {
      key: 'action',
      label: t('audit.table.action'),
      width: 120,
      render: (value) => <ActionBadge action={String(value)} />,
    },
    {
      key: 'entityType',
      label: t('audit.table.entity'),
      minWidth: 200,
      render: (_value, row) => {
        const id = shortId(row.entityId);
        return (
          <PrimarySecondary
            primary={`${row.entityType}${row.resource ? ` · ${row.resource}` : ''}`}
            secondary={id ? `ID ${id}` : null}
          />
        );
      },
    },
    {
      key: 'userId',
      label: t('audit.table.actor'),
      width: 150,
      render: (value) => {
        const id = shortId(String(value));
        return (
          <span title={String(value)} className="font-mono text-xs text-text-secondary">
            {id ?? '—'}
          </span>
        );
      },
    },
    {
      key: 'ipAddress',
      label: t('audit.table.ip'),
      minWidth: 180,
      render: (value, row) => (
        <NetworkCell
          ip={row.ipAddress ?? (value ? String(value) : null)}
          userAgent={row.userAgent}
        />
      ),
    },
  ];

  const activityColumns: GridColumn<ActivityItem>[] = [
    timestampColumn<ActivityItem>(),
    {
      key: 'kind',
      label: t('audit.table.kind'),
      width: 110,
      render: (value) => <KindBadge kind={String(value)} />,
    },
    {
      key: 'type',
      label: t('audit.table.action'),
      minWidth: 260,
      render: (value, row) => (
        <PrimarySecondary primary={String(value)} secondary={row.description} />
      ),
    },
    {
      key: 'severity',
      label: t('audit.table.severity'),
      width: 110,
      render: (value) =>
        value ? (
          <SeverityBadge severity={String(value)} />
        ) : (
          <span className="text-xs text-text-secondary">—</span>
        ),
    },
    {
      key: 'actor',
      label: t('audit.table.actor'),
      minWidth: 160,
      render: (value, row) => {
        const id = shortId(row.sourceId);
        return (
          <PrimarySecondary
            primary={String(value ?? '—')}
            secondary={id ? `ID ${id}` : null}
            mono
          />
        );
      },
    },
  ];

  const loginColumns: GridColumn<LoginHistoryItem>[] = [
    timestampColumn<LoginHistoryItem>(),
    {
      key: 'email',
      label: t('audit.table.email'),
      minWidth: 220,
      render: (value, row) => {
        const id = shortId(row.userId);
        return <PrimarySecondary primary={String(value)} secondary={id ? `ID ${id}` : null} />;
      },
    },
    {
      key: 'status',
      label: t('audit.table.status'),
      width: 120,
      render: (value) => <StatusBadge status={String(value)} />,
    },
    {
      key: 'ipAddress',
      label: t('audit.table.ip'),
      minWidth: 180,
      render: (value, row) => (
        <NetworkCell
          ip={row.ipAddress ?? (value ? String(value) : null)}
          userAgent={row.userAgent}
        />
      ),
    },
    {
      key: 'failureReason',
      label: t('audit.table.reason'),
      minWidth: 160,
      render: (value) =>
        value ? (
          <span className="text-xs text-text-secondary">{String(value)}</span>
        ) : (
          <span className="text-xs text-text-secondary">—</span>
        ),
    },
  ];

  const eventColumns: GridColumn<SystemEventItem>[] = [
    timestampColumn<SystemEventItem>(),
    {
      key: 'severity',
      label: t('audit.table.severity'),
      width: 110,
      render: (value) => <SeverityBadge severity={String(value)} />,
    },
    {
      key: 'source',
      label: t('audit.table.source'),
      minWidth: 130,
      render: (value) => (
        <span className="text-[13px] font-medium text-text-primary">{String(value)}</span>
      ),
    },
    {
      key: 'type',
      label: t('audit.table.event'),
      minWidth: 280,
      render: (value, row) => <PrimarySecondary primary={String(value)} secondary={row.message} />,
    },
  ];

  const logRowClass = (row: AuditLogItem) => (row.action === 'DELETE' ? 'bg-error/[0.035]' : '');
  const loginRowClass = (row: LoginHistoryItem) =>
    row.status === 'FAILED'
      ? 'bg-error/[0.035]'
      : row.status === 'LOCKED'
        ? 'bg-warning/[0.035]'
        : '';
  const eventRowClass = (row: SystemEventItem) =>
    row.severity === 'ERROR'
      ? 'bg-error/[0.035]'
      : row.severity === 'WARN'
        ? 'bg-warning/[0.035]'
        : '';
  const activityRowClass = (row: ActivityItem) =>
    row.severity === 'ERROR' ? 'bg-error/[0.035]' : '';

  const paginationProps = {
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    onPageChange: setPage,
    onPageSizeChange: setPageSize,
  };

  return (
    <ListPage
      title={t('audit.title')}
      subtitle={t('audit.subtitle')}
      onRefresh={() => activeQuery.refetch()}
      refreshing={activeQuery.isFetching}
      toolbar={
        <>
          <Tabs
            items={TABS.map((key) => ({ id: key, label: t(`audit.tabs.${key}`) }))}
            value={tab}
            onValueChange={changeTab}
            ariaLabel={t('audit.tabs.aria')}
            ariaControls="audit-tabpanel"
            idPrefix="audit-tab"
            className="px-6"
          />
          <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface/40 px-6 py-3">
            <input
              type="date"
              value={filters.from ?? ''}
              onChange={(event) => updateFilter({ from: event.target.value || undefined })}
              aria-label={t('audit.filters.from')}
              className={FIELD_CLASS}
            />
            <input
              type="date"
              value={filters.to ?? ''}
              onChange={(event) => updateFilter({ to: event.target.value || undefined })}
              aria-label={t('audit.filters.to')}
              className={FIELD_CLASS}
            />

            {tab === 'logs' && (
              <>
                <select
                  value={filters.action ?? ''}
                  onChange={(event) => updateFilter({ action: event.target.value || undefined })}
                  aria-label={t('audit.filters.action')}
                  className={FIELD_CLASS}
                >
                  <option value="">{t('audit.filters.allActions')}</option>
                  {['CREATE', 'UPDATE', 'DELETE'].map((action) => (
                    <option key={action} value={action}>
                      {t(`audit.badges.action.${action}`)}
                    </option>
                  ))}
                </select>
                <input
                  value={filters.entityType ?? ''}
                  onChange={(event) =>
                    updateFilter({ entityType: event.target.value || undefined })
                  }
                  placeholder={t('audit.filters.entityType')}
                  aria-label={t('audit.filters.entityType')}
                  className={FIELD_CLASS}
                />
              </>
            )}

            {tab === 'activity' && (
              <>
                <select
                  value={filters.kind ?? ''}
                  onChange={(event) => updateFilter({ kind: event.target.value || undefined })}
                  aria-label={t('audit.filters.kind')}
                  className={FIELD_CLASS}
                >
                  <option value="">{t('audit.filters.allKinds')}</option>
                  {['AUDIT', 'LOGIN', 'SYSTEM'].map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`audit.badges.kind.${kind}`)}
                    </option>
                  ))}
                </select>
                <input
                  value={filters.search ?? ''}
                  onChange={(event) => updateFilter({ search: event.target.value || undefined })}
                  placeholder={t('audit.filters.search')}
                  aria-label={t('audit.filters.search')}
                  className={FIELD_CLASS}
                />
              </>
            )}

            {tab === 'logins' && (
              <>
                <input
                  value={filters.email ?? ''}
                  onChange={(event) => updateFilter({ email: event.target.value || undefined })}
                  placeholder={t('audit.filters.email')}
                  aria-label={t('audit.filters.email')}
                  className={FIELD_CLASS}
                />
                <select
                  value={filters.status ?? ''}
                  onChange={(event) => updateFilter({ status: event.target.value || undefined })}
                  aria-label={t('audit.filters.status')}
                  className={FIELD_CLASS}
                >
                  <option value="">{t('audit.filters.allStatuses')}</option>
                  {['SUCCESS', 'FAILED', 'LOCKED'].map((status) => (
                    <option key={status} value={status}>
                      {t(`audit.badges.status.${status}`)}
                    </option>
                  ))}
                </select>
              </>
            )}

            {tab === 'events' && (
              <>
                <select
                  value={filters.severity ?? ''}
                  onChange={(event) => updateFilter({ severity: event.target.value || undefined })}
                  aria-label={t('audit.filters.severity')}
                  className={FIELD_CLASS}
                >
                  <option value="">{t('audit.filters.allSeverities')}</option>
                  {['INFO', 'WARN', 'ERROR'].map((severity) => (
                    <option key={severity} value={severity}>
                      {t(`audit.badges.severity.${severity}`)}
                    </option>
                  ))}
                </select>
                <input
                  value={filters.source ?? ''}
                  onChange={(event) => updateFilter({ source: event.target.value || undefined })}
                  placeholder={t('audit.filters.source')}
                  aria-label={t('audit.filters.source')}
                  className={FIELD_CLASS}
                />
                <input
                  value={filters.search ?? ''}
                  onChange={(event) => updateFilter({ search: event.target.value || undefined })}
                  placeholder={t('audit.filters.search')}
                  aria-label={t('audit.filters.search')}
                  className={FIELD_CLASS}
                />
              </>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setFilters({});
                  setPage(1);
                }}
                className="text-xs font-semibold text-accent hover:underline"
              >
                {t('audit.filters.clear')}
              </button>
            )}
          </div>
        </>
      }
      contentPadding={false}
      contentClassName="p-0"
      pagination={<ListPagination {...paginationProps} />}
    >
      <div
        id="audit-tabpanel"
        role="tabpanel"
        aria-labelledby={`audit-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col px-6 py-4"
      >
        {activeQuery.isError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 text-sm text-error"
          >
            {t('audit.errors.load')}
            <button
              type="button"
              onClick={() => void activeQuery.refetch()}
              className="font-semibold text-accent"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {tab === 'logs' && (
          <AuditGrid
            items={items as AuditLogItem[]}
            columns={logColumns}
            loading={logsQuery.isPending}
            onRowClick={(row) => setSelected(row)}
            emptyMessage={t('audit.empty.title')}
            getRowClassName={logRowClass}
          />
        )}
        {tab === 'activity' && (
          <AuditGrid
            items={items as ActivityItem[]}
            columns={activityColumns}
            loading={activityQuery.isPending}
            onRowClick={(row) => setSelected(row)}
            emptyMessage={t('audit.empty.title')}
            getRowClassName={activityRowClass}
          />
        )}
        {tab === 'logins' && (
          <AuditGrid
            items={items as LoginHistoryItem[]}
            columns={loginColumns}
            loading={loginsQuery.isPending}
            onRowClick={(row) => setSelected(row)}
            emptyMessage={t('audit.empty.title')}
            getRowClassName={loginRowClass}
          />
        )}
        {tab === 'events' && (
          <AuditGrid
            items={items as SystemEventItem[]}
            columns={eventColumns}
            loading={eventsQuery.isPending}
            onRowClick={(row) => setSelected(row)}
            emptyMessage={t('audit.empty.title')}
            getRowClassName={eventRowClass}
          />
        )}
      </div>
      <AuditDetailDrawer item={selected} onClose={() => setSelected(null)} />
    </ListPage>
  );
}
