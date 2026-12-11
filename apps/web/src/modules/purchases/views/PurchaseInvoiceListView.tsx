import { RotateCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DocumentStateBadge } from '@/core/components/DocumentStateBadge';
import { ListPagination } from '@/core/components/ListPagination';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import {
  usePurchaseInvoices,
  invoiceBalance,
  type PurchaseInvoice,
} from '@/modules/purchases/hooks/usePurchaseInvoices';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { formatMoney } from '@/shared/lib/format';

export function PurchaseInvoiceListView() {
  const navigate = useNavigate();
  const { data: invoices, isLoading, isFetching, refetch } = usePurchaseInvoices();

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return invoices ?? [];
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...(invoices ?? [])].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [invoices ?? [], sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<PurchaseInvoice>[] = [
    { key: 'invoiceNumber', label: 'Factura', width: 150, sortable: true },
    {
      key: 'vendorId',
      label: 'Proveedor',
      sortable: true,
      render: (_, row) => row.vendorId,
    },
    {
      key: 'issueDate',
      label: 'Emisión',
      width: 130,
      sortable: true,
      render: (value) => (value ? new Date(value as string).toLocaleDateString() : '-'),
    },
    {
      key: 'total',
      label: 'Total',
      width: 140,
      align: 'right',
      sortable: true,
      render: (_, row) => formatMoney(row.total, row.currency),
    },
    {
      key: 'balance',
      label: 'Saldo',
      width: 140,
      align: 'right',
      sortable: true,
      render: (_, row) => formatMoney(invoiceBalance(row), row.currency),
    },
    {
      key: 'matchStatus',
      label: 'Conciliación',
      width: 130,
      sortable: true,
      render: (_, row) => row.matchStatus ?? '-',
    },
    {
      key: 'status',
      label: 'Estado',
      width: 150,
      sortable: true,
      render: (_, row) => <DocumentStateBadge status={row.status as never} size="sm" />,
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <div>
          <h1 className="text-lg font-bold text-text-primary">Facturas de compra</h1>
          <p className="text-xs text-text-secondary">
            Recepción, conciliación y pago de facturas de proveedor
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-secondary">{pagination.total} facturas</span>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Actualizar"
            title="Actualizar"
            className="rounded-lg border border-border p-1.5 text-text-secondary transition-colors hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCw size={14} aria-hidden="true" className={isFetching ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => navigate('/purchasing/invoices/new')}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90"
          >
            Nueva factura
          </button>
        </div>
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
          emptyMessage="No hay facturas registradas"
          onRowClick={(row) => navigate(`/purchasing/invoices/${row.id}`)}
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
