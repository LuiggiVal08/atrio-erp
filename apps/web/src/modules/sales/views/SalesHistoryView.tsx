import { ArrowLeft, Receipt, RotateCw, ShoppingBag } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ListPagination } from '@/core/components/ListPagination';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useClients } from '@/shared/hooks/useClients';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { formatMoney } from '@/shared/lib/format';

import { useSalesInvoices } from '../hooks/useSalesInvoices';

const STATUS_OPTIONS = [
  { value: '', label: 'Todas' },
  { value: 'paid', label: 'Pagada' },
  { value: 'pending_payment', label: 'Pendiente' },
  { value: 'approved', label: 'Aprobada' },
  { value: 'completed', label: 'Completada' },
  { value: 'draft', label: 'Borrador' },
  { value: 'cancelled', label: 'Anulada' },
] as const;

const STATUS_LABELS: Record<string, string> = {
  paid: 'Pagada',
  pending_payment: 'Pendiente',
  approved: 'Aprobada',
  completed: 'Completada',
  draft: 'Borrador',
  cancelled: 'Anulada',
};

type SalesRow = {
  id: string;
  documentId: string;
  clientId: string;
  clientName: string;
  dateKey: string;
  total: number;
  currency: string;
  status: string;
};

function toDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function presetBounds(preset: string | null): { from?: string; to?: string } {
  if (preset !== 'today' && preset !== 'thisMonth') return {};
  const now = new Date();
  if (preset === 'today') {
    const day = toDateKey(now);
    return { from: day, to: day };
  }
  return { from: toDateKey(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDateKey(now) };
}

export function SalesHistoryView() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: invoices = [], isLoading, refetch, isFetching } = useSalesInvoices();
  const { data: clients = [] } = useClients();

  const bounds = presetBounds(params.get('preset'));
  const from = params.get('from') ?? bounds.from ?? '';
  const to = params.get('to') ?? bounds.to ?? '';
  const status = params.get('status') ?? '';

  function updateFilter(key: 'from' | 'to' | 'status', value: string) {
    const next = new URLSearchParams(params);
    next.delete('preset');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  function clearFilters() {
    setParams(new URLSearchParams(), { replace: true });
  }

  const clientMap = useMemo(
    () => new Map(clients.map((client) => [client.id, client.legalName])),
    [clients],
  );

  const rows: SalesRow[] = useMemo(
    () =>
      invoices.map((invoice) => ({
        id: invoice.id,
        documentId: invoice.documentId,
        clientId: invoice.clientId,
        clientName: clientMap.get(invoice.clientId) ?? `Cliente ${invoice.clientId.slice(0, 8)}`,
        dateKey: toDateKey(invoice.createdAt),
        total: Number(invoice.total),
        currency: invoice.currency,
        status: invoice.status,
      })),
    [invoices, clientMap],
  );

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (status && row.status !== status) return false;
        if (from && row.dateKey < from) return false;
        if (to && row.dateKey > to) return false;
        return true;
      }),
    [rows, status, from, to],
  );

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return filtered;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [filtered, sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, {
    resetKey: `${from}|${to}|${status}|${sortColumn}|${sortDirection}`,
  });

  const columns: GridColumn<SalesRow>[] = [
    {
      key: 'dateKey',
      label: 'Fecha',
      width: 120,
      render: (_value, row) => new Date(`${row.dateKey}T00:00:00`).toLocaleDateString(),
    },
    {
      key: 'documentId',
      label: 'Documento',
      width: 160,
      render: (value) => (
        <span className="font-mono text-xs text-text-secondary" title={String(value)}>
          {String(value).slice(0, 8).toUpperCase()}
        </span>
      ),
    },
    { key: 'clientName', label: 'Cliente', minWidth: 200 },
    {
      key: 'total',
      label: 'Total',
      width: 140,
      align: 'right',
      render: (_value, row) => formatMoney(row.total, row.currency),
    },
    {
      key: 'status',
      label: 'Estado',
      width: 130,
      render: (value) => STATUS_LABELS[String(value)] ?? String(value),
    },
  ];

  const hasFilters = Boolean(from || to || status);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/10 p-2 text-accent">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text-primary">Ventas</h1>
            <p className="text-sm text-text-secondary">Historial de ventas y facturas</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/pos')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" /> Volver a ventas
          </button>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Recargar datos"
            title="Recargar datos"
            className="rounded-lg border border-border p-1.5 text-text-secondary transition-colors hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCw size={14} aria-hidden="true" className={isFetching ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-b border-border px-6 py-3">
        <label className="grid gap-1 text-xs font-medium text-text-secondary">
          Desde
          <input
            type="date"
            value={from}
            onChange={(event) => updateFilter('from', event.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-text-secondary">
          Hasta
          <input
            type="date"
            value={to}
            onChange={(event) => updateFilter('to', event.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-text-secondary">
          Estado
          <select
            value={status}
            onChange={(event) => updateFilter('status', event.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text-primary"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            Limpiar filtros
          </button>
        )}
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-text-secondary">
          <Receipt size={14} aria-hidden="true" />
          {filtered.length} {filtered.length === 1 ? 'venta' : 'ventas'}
        </span>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <VirtualGrid
          data={pagination.pageItems}
          onSort={(col, dir) => {
            setSortColumn(String(col));
            setSortDirection(dir);
          }}
          sortColumn={sortColumn ?? undefined}
          sortDirection={sortDirection}
          columns={columns}
          loading={isLoading}
          emptyMessage={
            hasFilters
              ? 'No hay ventas para los filtros seleccionados'
              : 'No hay ventas registradas'
          }
        />
        <div className="mt-3 border-t border-border pt-3">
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
