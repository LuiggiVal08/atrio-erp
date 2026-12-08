import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  usePurchaseReturns,
  useDeletePurchaseReturn,
  type PurchaseReturn,
} from '@/modules/purchases/hooks/usePurchaseReturns';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { DocumentStateBadge } from '@/core/components/DocumentStateBadge';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { Plus, RotateCcw, CheckCircle2, RotateCw } from 'lucide-react';
import { Modal } from '@/core/components/Modal';
import { usePurchaseOrder, usePurchaseOrders } from '@/modules/purchases/hooks/usePurchaseOrders';
import {
  useCreatePurchaseReturn,
  useUpdatePurchaseReturnStatus,
} from '@/modules/purchases/hooks/usePurchaseReturns';
import { toastService } from '@/core/services/toast-service';
import { ListPagination } from '@/core/components/ListPagination';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { FormInput, FormSelect } from '@/shared/form';
import {
  purchaseReturnSchema,
  type PurchaseReturnValues,
} from '@/shared/validation/purchase-return';

export function PurchaseReturnListView() {
  const { t } = useTranslation();
  const { data: returns = [], isLoading, refetch, isFetching } = usePurchaseReturns();
  const deleteMutation = useDeletePurchaseReturn();
  const { data: orders = [] } = usePurchaseOrders();
  const createMutation = useCreatePurchaseReturn();
  const updateStatusMutation = useUpdatePurchaseReturnStatus();
  const [open, setOpen] = useState(false);

  const form = useForm({
    defaultValues: {
      orderId: '',
      purchaseOrderLineId: '',
      quantity: 1,
      reasonCode: 'factory_defect',
      reason: '',
      total: undefined,
      supplierCreditNo: '',
      lotNumber: '',
      serialNumber: '',
      expirationDate: '',
    } as PurchaseReturnValues,
    validators: { onSubmit: purchaseReturnSchema },
    onSubmit: async ({ value }) => {
      const amount = value.total ?? 0;
      const quantity = value.quantity ?? 0;
      if (!selectedReturnLine || selectedReturnLine.lineId !== value.purchaseOrderLineId) {
        toastService.error('Devolución no creada', 'Selecciona una línea recibida con saldo disponible.');
        return;
      }
      try {
        await createMutation.mutateAsync({
          orderId: value.orderId,
          reason: value.reason.trim(),
          reasonCode: value.reasonCode,
          resolution: value.supplierCreditNo ? 'supplier_credit' : 'supplier_replacement',
          supplierCreditNo: value.supplierCreditNo || undefined,
          subtotal: amount,
          taxAmount: 0,
          total: amount,
          lines: [
            {
              purchaseOrderLineId: value.purchaseOrderLineId,
              productId: selectedReturnLine.productId,
              warehouseId: selectedReturnLine.warehouseId,
              quantity,
              unitPrice: amount / quantity,
              ...(value.lotNumber ? { lotNumber: value.lotNumber } : {}),
              ...(value.serialNumber ? { serialNumber: value.serialNumber } : {}),
              ...(value.expirationDate ? { expirationDate: value.expirationDate } : {}),
            },
          ],
        });
        toastService.success(
          'Devolución creada',
          'La devolución quedó registrada para procesamiento.',
        );
        setOpen(false);
        form.reset(
          {
            ...value,
            reason: '',
            total: undefined,
            purchaseOrderLineId: '',
            supplierCreditNo: '',
            lotNumber: '',
            serialNumber: '',
            expirationDate: '',
            quantity: 1,
          },
          { keepDefaultValues: true },
        );
      } catch {
        toastService.error(
          'No se pudo crear la devolución',
          'Verifique la orden, el almacén y los datos de la línea.',
        );
      }
    },
  });

  const selectedOrderId = useStore(form.store, (state) => state.values.orderId);
  const selectedLineId = useStore(form.store, (state) => state.values.purchaseOrderLineId);
  const { data: selectedOrder } = usePurchaseOrder(selectedOrderId || undefined);
  useEffect(() => {
    form.setFieldValue('purchaseOrderLineId', '');
  }, [form, selectedOrderId]);
  const reservedByLine = new Map<string, number>();
  for (const ret of returns) {
    if (ret.purchaseOrderId !== selectedOrderId || ['rejected', 'cancelled'].includes(ret.status)) continue;
    for (const line of ret.lines ?? []) {
      if (!line.purchaseOrderLineId) continue;
      reservedByLine.set(
        line.purchaseOrderLineId,
        (reservedByLine.get(line.purchaseOrderLineId) ?? 0) + line.quantity,
      );
    }
  }
  const returnableLines = (selectedOrder?.lines ?? []).flatMap((line) => {
    if (!line.productId || !line.warehouseId) return [];
    const productId = line.productId;
    const warehouseId = line.warehouseId;
    const available = Math.max(
      0,
      (line.receivedQuantity ?? 0) - (line.damagedQuantity ?? 0) -
        (reservedByLine.get(line.lineId) ?? 0),
    );
    return available > 0 ? [{ ...line, productId, warehouseId, available }] : [];
  });
  const selectedReturnLine = returnableLines.find((line) => line.lineId === selectedLineId);

  
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return returns ?? [];
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...returns ?? []].sort((a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]));
  }, [returns ?? [], sortColumn, sortDirection]);
const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<PurchaseReturn>[] = [
    { key: 'id', label: 'ID', width: 280 },
    {
      key: 'reasonCode',
      label: 'Motivo',
      width: 160,
      render: (value) => String(value || 'other').replaceAll('_', ' '),
    },
    { key: 'reason', label: t('purchasing.returnReason'), sortable: true },
    {
      key: 'total',
      label: t('purchasing.returnTotal'),
      width: 120,
      align: 'right',
      render: (v) => (v as number).toLocaleString('es-VE', { minimumFractionDigits: 2 }),
    },
    {
      key: 'returnedAt',
      label: t('purchasing.returnDate'),
      width: 140,
      render: (v) => new Date(v as string).toLocaleDateString(),
    },
    {
      key: 'status',
      label: t('purchasing.returnStatus'),
      width: 130,
      render: (_, row) => (
        <DocumentStateBadge
          status={row.status as any}
          size="sm"
          allowedActions={[
            { type: 'delete', label: t('common.delete'), requiresConfirmation: true },
          ]}
          onAction={() => deleteMutation.mutate(row.id)}
        />
      ),
    },
    {
      key: 'actions',
      label: '',
      width: 130,
      align: 'right',
      render: (_value, row) =>
        row.status === 'draft' || row.status === 'pending' ? (
          <button
            type="button"
            disabled={updateStatusMutation.isPending}
            onClick={() => updateStatusMutation.mutate({ id: row.id, status: 'approved' })}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:border-accent hover:text-accent"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Procesar
          </button>
        ) : null,
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-accent/10 p-2 text-accent">
            <RotateCcw className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text-primary">{t('purchasing.returns')}</h1>
            <p className="text-sm text-text-secondary">
              {pagination.total} devoluciones registradas
            </p>
          </div>
        </div>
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
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent"
          >
            <Plus className="h-4 w-4" /> Nueva devolución
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <VirtualGrid
          data={pagination.pageItems} onSort={(col, dir) => { setSortColumn(String(col)); setSortDirection(dir); }} sortColumn={sortColumn ?? undefined} sortDirection={sortDirection}
          columns={columns}
          loading={isLoading}
          emptyMessage={t('purchasing.returnsEmpty')}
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
      <Modal open={open} onClose={() => setOpen(false)} title="Nueva devolución a proveedor">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="grid gap-4"
        >
          <FormSelect
            form={form}
            name="orderId"
            label="Orden recibida"
            placeholder="Seleccionar orden"
            required
            options={orders
              .filter((order) => ['received', 'partial', 'invoiced'].includes(order.status))
              .map((order) => ({
                value: order.id,
                label: order.documentId || order.id,
              }))}
          />
          <FormSelect
            form={form}
            name="purchaseOrderLineId"
            label="Línea recibida"
            placeholder="Seleccionar línea"
            required
            options={returnableLines.map((line) => ({
              value: line.lineId,
              label: `${line.description} — ${line.available} ${line.unitOfMeasure ?? ''}`,
            }))}
          />
          {selectedReturnLine && (
            <p className="text-xs text-text-secondary">
              Disponible para devolver: {selectedReturnLine.available} {selectedReturnLine.unitOfMeasure ?? ''}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormInput
              form={form}
              name="quantity"
              label="Cantidad"
              type="number"
              min="0.0001"
              max={selectedReturnLine?.available}
              step="0.000001"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormInput
              form={form}
              name="lotNumber"
              label="Lote de origen"
              placeholder="Opcional"
            />
            <FormInput
              form={form}
              name="serialNumber"
              label="Serial"
              placeholder="Opcional"
            />
            <FormInput
              form={form}
              name="expirationDate"
              label="Vencimiento"
              type="date"
            />
          </div>
          <FormSelect
            form={form}
            name="reasonCode"
            label="Motivo"
            options={[
              { value: 'factory_defect', label: 'Defecto de fábrica' },
              { value: 'wrong_item', label: 'Artículo incorrecto' },
              { value: 'excess', label: 'Mercancía sobrante' },
              { value: 'expired', label: 'Producto vencido' },
              { value: 'damaged', label: 'Producto dañado' },
              { value: 'other', label: 'Otro' },
            ]}
          />
          <FormInput
            form={form}
            name="reason"
            label="Detalle"
            placeholder="Descripción de la devolución"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <FormInput
              form={form}
              name="total"
              label="Valor devuelto"
              type="number"
              min="0"
              step="0.01"
            />
            <FormInput
              form={form}
              name="supplierCreditNo"
              label="Nota/crédito proveedor"
              placeholder="Opcional"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
            >
              {createMutation.isPending ? 'Guardando...' : 'Crear devolución'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
