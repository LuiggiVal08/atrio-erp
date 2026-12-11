import { Drawer, Switch } from '@heroui/react';
import { useForm } from '@tanstack/react-form';
import { Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { Modal } from '@/core/components/Modal';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { toastService } from '@/core/services/toast-service';
import { useInventoryList, useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { useReorderPoints } from '@/modules/inventory/hooks/useReorderPoints';
import { useStockBalances } from '@/modules/inventory/hooks/useStockMovements';
import {
  useTransfers,
  useCreateTransfer,
  useDispatchTransfer,
  useReceiveTransfer,
  useCancelTransfer,
  type StockTransfer,
} from '@/modules/inventory/hooks/useTransfers';
import { useWarehouses } from '@/modules/inventory/hooks/useWarehouses';
import {
  applyServerErrors,
  clearServerErrors,
  FormCombobox,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { controlClass } from '@/shared/form/styles';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { transferFormSchema, type TransferFormValues } from '@/shared/validation/transfer';

type TransferPreselection = {
  active: boolean;
  productId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  quantity: string;
};

type TransferCreateFormProps = {
  preselection: TransferPreselection;
  onClose: () => void;
};

function TransferCreateForm({ preselection, onClose }: TransferCreateFormProps) {
  const { t } = useTranslation();
  const createMutation = useCreateTransfer();
  const { data: warehouses } = useWarehouses();
  const { data: products = [] } = useInventoryProducts();
  const { data: stockBalances = [] } = useStockBalances();
  const { data: reorderPoints = [] } = useReorderPoints();
  const [serverError, setServerError] = useState('');

  const form = useForm({
    defaultValues: {
      productId: preselection.productId,
      fromWarehouseId: preselection.sourceWarehouseId,
      toWarehouseId: preselection.destinationWarehouseId,
      quantity: preselection.quantity,
    } satisfies TransferFormValues,
    validators: { onSubmit: transferFormSchema },
    onSubmit: async ({ value }) => {
      if (createMutation.isPending) return;
      setServerError('');
      try {
        await createMutation.mutateAsync({
          productId: value.productId,
          fromWarehouseId: value.fromWarehouseId,
          toWarehouseId: value.toWarehouseId,
          quantity: Number(value.quantity),
        });
        toastService.success(
          t('inventory.transfer.createdSuccessTitle'),
          t('inventory.transfer.createdSuccessBody'),
        );
        clearServerErrors(form);
        form.reset();
        onClose();
      } catch (error) {
        const result = applyServerErrors(form, error);
        const message = resolveServerErrorMessage(result, t('inventory.transfer.createErrorBody'));
        setServerError(message);
        toastService.error(
          t('inventory.transfer.createErrorTitle'),
          message || t('inventory.transfer.createErrorBody'),
        );
      }
    },
  });

  return (
    <>
      <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <p className="mb-6 text-sm text-text-secondary">{t('inventory.transfer.subtitle')}</p>
        <form
          id="transfer-create"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="space-y-6"
        >
          <form.Subscribe
            selector={(state) => ({
              productId: state.values.productId,
              fromWarehouseId: state.values.fromWarehouseId,
              toWarehouseId: state.values.toWarehouseId,
              quantity: state.values.quantity,
            })}
          >
            {({ productId, fromWarehouseId, toWarehouseId, quantity }) => {
              const balancesForProduct = stockBalances.filter(
                (balance) => balance.productId === productId,
              );
              const stockByWarehouse = new Map(
                balancesForProduct.map((balance) => [
                  balance.warehouseId,
                  Math.max(0, Number(balance.quantity) - Number(balance.committedQuantity ?? 0)),
                ]),
              );
              const originOptions = (warehouses ?? [])
                .filter((warehouse) => warehouse.id !== toWarehouseId)
                .map((warehouse) => {
                  const available = stockByWarehouse.get(warehouse.id) ?? 0;
                  return {
                    value: warehouse.id,
                    label: `${warehouse.name} — Disp: ${available} uds`,
                    disabled: available <= 0,
                  };
                });
              const destinationOptions = (warehouses ?? [])
                .filter((warehouse) => warehouse.id !== fromWarehouseId)
                .map((warehouse) => ({ value: warehouse.id, label: warehouse.name }));

              const destinationStock = toWarehouseId
                ? (stockByWarehouse.get(toWarehouseId) ?? 0)
                : 0;
              const maxQuantity =
                reorderPoints.find(
                  (point) =>
                    point.productId === productId &&
                    point.warehouseId === toWarehouseId &&
                    point.isActive !== false,
                )?.maxQuantity ??
                balancesForProduct.find((balance) => balance.warehouseId === toWarehouseId)?.product
                  .maxStock ??
                null;
              const parsedQuantity = Number(quantity);
              const exceedsMax =
                !!toWarehouseId &&
                maxQuantity != null &&
                maxQuantity > 0 &&
                Number.isFinite(maxQuantity) &&
                Number.isFinite(parsedQuantity) &&
                destinationStock + parsedQuantity > maxQuantity;

              return (
                <>
                  <fieldset className="space-y-3">
                    <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      {t('inventory.transfer.product')}
                    </legend>
                    <FormCombobox
                      form={form}
                      name="productId"
                      label={t('inventory.transfer.product')}
                      placeholder={t('inventory.transfer.selectProduct')}
                      options={products.map((product) => ({
                        id: product.id,
                        name: `${product.sku} — ${product.name}${product.barcode ? ` (${product.barcode})` : ''}`,
                      }))}
                      required
                    />
                  </fieldset>

                  <fieldset className="space-y-3">
                    <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      {t('inventory.transfer.from')} / {t('inventory.transfer.to')}
                    </legend>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <FormSelect
                        form={form}
                        id="transfer-origin-warehouse"
                        name="fromWarehouseId"
                        label={t('inventory.transfer.from')}
                        placeholder={t('inventory.transfer.selectOrigin')}
                        options={originOptions}
                        disabled={!productId}
                        onValueChange={(value) => {
                          if (value && value === form.getFieldValue('toWarehouseId')) {
                            form.setFieldValue('toWarehouseId', '');
                          }
                          setServerError('');
                        }}
                        required
                      />
                      <FormSelect
                        form={form}
                        name="toWarehouseId"
                        label={t('inventory.transfer.to')}
                        placeholder={t('inventory.transfer.selectDestination')}
                        options={destinationOptions}
                        disabled={!productId}
                        onValueChange={(value) => {
                          if (value && value === form.getFieldValue('fromWarehouseId')) {
                            form.setFieldValue('fromWarehouseId', '');
                          }
                          setServerError('');
                        }}
                        required
                      />
                    </div>
                  </fieldset>

                  <fieldset className="space-y-3">
                    <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      {t('inventory.transfer.quantity')}
                    </legend>
                    <FormInput
                      form={form}
                      name="quantity"
                      label={t('inventory.transfer.quantity')}
                      inputMode="decimal"
                      step="0.01"
                      className="max-w-[12rem]"
                      required
                    />
                    {exceedsMax && (
                      <p
                        role="status"
                        className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning"
                      >
                        {`Excede el stock máximo configurado: ${destinationStock} + ${parsedQuantity} > ${maxQuantity} uds.`}
                      </p>
                    )}
                  </fieldset>

                  {serverError && (
                    <p role="alert" className="rounded-lg bg-error/10 px-3 py-2 text-sm text-error">
                      {serverError}
                    </p>
                  )}
                </>
              );
            }}
          </form.Subscribe>
        </form>
      </Drawer.Body>

      <Drawer.Footer className="shrink-0 border-t border-border px-6 py-4">
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="transfer-create"
            disabled={createMutation.isPending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            {t('common.create')}
          </button>
        </div>
      </Drawer.Footer>
    </>
  );
}

export function TransferListView() {
  const { t, locale } = useTranslation();
  const { data: transfers, isLoading, isError, error, refetch, isFetching } = useTransfers();
  const dispatchMutation = useDispatchTransfer();
  const receiveMutation = useReceiveTransfer();
  const cancelMutation = useCancelTransfer();
  const { data: warehouses } = useWarehouses();
  useInventoryList();
  const { data: products = [] } = useInventoryProducts();

  const [searchParams, setSearchParams] = useSearchParams();
  const preselection: TransferPreselection = {
    active: !!(
      searchParams.get('productId') ||
      searchParams.get('sourceWarehouseId') ||
      searchParams.get('destinationWarehouseId') ||
      searchParams.get('quantity')
    ),
    productId: searchParams.get('productId') ?? '',
    sourceWarehouseId: searchParams.get('sourceWarehouseId') ?? '',
    destinationWarehouseId: searchParams.get('destinationWarehouseId') ?? '',
    quantity: searchParams.get('quantity') ?? '',
  };

  const [showForm, setShowForm] = useState(preselection.active);

  useEffect(() => {
    if (!showForm || !preselection.active) return;
    document.getElementById('transfer-origin-warehouse')?.focus();
  }, [showForm, preselection.active]);

  const clearDeepLinkParams = () => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete('productId');
        next.delete('sourceWarehouseId');
        next.delete('destinationWarehouseId');
        next.delete('quantity');
        return next;
      },
      { replace: true },
    );
  };
  const [confirm, setConfirm] = useState<{
    action: 'dispatch' | 'receive' | 'cancel';
    transfer: StockTransfer;
  } | null>(null);
  const [receiveQuantity, setReceiveQuantity] = useState('');
  const [closeShortage, setCloseShortage] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  const pendingQuantity = (transfer: StockTransfer) =>
    Number(transfer.quantity) -
    Number(transfer.receivedQuantity ?? 0) -
    Number(transfer.shortageQuantity ?? 0);

  const openForm = () => setShowForm(true);

  const closeForm = () => {
    clearDeepLinkParams();
    setShowForm(false);
  };

  const openConfirm = (action: 'dispatch' | 'receive' | 'cancel', transfer: StockTransfer) => {
    setConfirm({ action, transfer });
    setConfirmError('');
    if (action === 'receive') {
      setReceiveQuantity(String(pendingQuantity(transfer)));
      setCloseShortage(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { action, transfer } = confirm;
    if (action === 'dispatch') {
      try {
        await dispatchMutation.mutateAsync(transfer.id);
        toastService.success(
          t('inventory.transfer.dispatchSuccessTitle'),
          t('inventory.transfer.dispatchSuccessBody'),
        );
        setConfirm(null);
      } catch {
        toastService.error(
          t('inventory.transfer.dispatchErrorTitle'),
          t('inventory.transfer.dispatchErrorBody'),
        );
      }
      return;
    }
    if (action === 'receive') {
      const pending = pendingQuantity(transfer);
      const parsed = Number(receiveQuantity);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > pending) {
        setConfirmError(t('inventory.transfer.receiveInvalidQuantity'));
        return;
      }
      if (parsed <= 0 && !closeShortage) {
        setConfirmError(t('inventory.transfer.receivePositiveQuantity'));
        return;
      }
      try {
        await receiveMutation.mutateAsync({
          id: transfer.id,
          quantity: parsed,
          closeShortage: parsed < pending ? closeShortage : undefined,
        });
        toastService.success(
          t('inventory.transfer.receiveSuccessTitle'),
          t('inventory.transfer.receiveSuccessBody'),
        );
        setConfirm(null);
      } catch {
        toastService.error(
          t('inventory.transfer.receiveErrorTitle'),
          t('inventory.transfer.receiveErrorBody'),
        );
      }
      return;
    }
    try {
      await cancelMutation.mutateAsync(transfer.id);
      toastService.success(t('inventory.transfer.cancelSuccessTitle'), '');
      setConfirm(null);
    } catch {
      toastService.error(t('inventory.transfer.cancelErrorTitle'), t('common.saveUnconfirmed'));
    }
  };

  const warehouseName = (warehouseId: unknown) =>
    warehouses?.find((warehouse) => warehouse.id === warehouseId)?.name ??
    String(warehouseId ?? '');
  const productName = (productId: unknown) =>
    products.find((product) => product.id === productId)?.name ?? String(productId ?? '');

  const statusLabel = (status: string) => {
    switch (status) {
      case 'pending':
        return t('inventory.transfer.status.pending');
      case 'in_transit':
        return t('inventory.transfer.status.in_transit');
      case 'completed':
        return t('inventory.transfer.status.completed');
      case 'cancelled':
        return t('inventory.transfer.status.cancelled');
      default:
        return status;
    }
  };

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return transfers ?? [];
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...(transfers ?? [])].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [transfers ?? [], sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<StockTransfer>[] = [
    {
      key: 'productId',
      label: t('inventory.transfer.product'),
      sortable: true,
      render: (value) => productName(value),
    },
    {
      key: 'fromWarehouseId',
      label: t('inventory.transfer.from'),
      render: (value) => warehouseName(value),
    },
    {
      key: 'toWarehouseId',
      label: t('inventory.transfer.to'),
      render: (value) => warehouseName(value),
    },
    {
      key: 'quantity',
      label: t('inventory.transfer.quantity'),
      width: 90,
      align: 'right',
      render: (value) => (
        <span className="font-mono tabular-nums">{Number(value).toLocaleString(locale)}</span>
      ),
    },
    {
      key: 'receivedQuantity',
      label: t('inventory.transfer.received'),
      width: 90,
      align: 'right',
      render: (value) => (
        <span className="font-mono tabular-nums">{Number(value ?? 0).toLocaleString(locale)}</span>
      ),
    },
    {
      key: 'shortageQuantity',
      label: t('inventory.transfer.shortage'),
      width: 90,
      align: 'right',
      render: (value) => (
        <span className="font-mono tabular-nums text-warning">
          {Number(value ?? 0).toLocaleString(locale)}
        </span>
      ),
    },
    {
      key: 'status',
      label: t('inventory.transfer.statusLabel'),
      width: 110,
      render: (value) => {
        const status = String(value);
        const classes =
          status === 'completed'
            ? 'bg-success/10 text-success'
            : status === 'cancelled'
              ? 'bg-error/10 text-error'
              : status === 'in_transit'
                ? 'bg-info/10 text-info'
                : 'bg-warning/10 text-warning';
        return (
          <span className={`rounded-full px-2 py-1 text-xs font-medium ${classes}`}>
            {statusLabel(status)}
          </span>
        );
      },
    },
    {
      key: 'createdAt',
      label: t('inventory.stockView.date'),
      width: 130,
      render: (v) => new Date(v as string).toLocaleDateString(locale),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      width: 230,
      align: 'center',
      render: (_value, transfer) => {
        if (transfer.status === 'pending') {
          return (
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  openConfirm('dispatch', transfer);
                }}
                disabled={dispatchMutation.isPending}
                className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-on-accent disabled:opacity-50"
              >
                {t('inventory.transfer.dispatch')}
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  openConfirm('cancel', transfer);
                }}
                disabled={cancelMutation.isPending}
                className="rounded-lg border border-border px-3 py-1 text-xs text-text-secondary hover:text-error disabled:opacity-50"
              >
                {t('inventory.transfer.cancelAction')}
              </button>
            </div>
          );
        }
        if (transfer.status === 'in_transit') {
          return (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                openConfirm('receive', transfer);
              }}
              disabled={receiveMutation.isPending}
              className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-on-accent disabled:opacity-50"
            >
              {t('inventory.transfer.receive')}
            </button>
          );
        }
        return <span className="text-xs text-text-secondary">—</span>;
      },
    },
  ];

  return (
    <ListPage
      title={t('inventory.transfer.title')}
      subtitle={t('inventory.transfer.subtitle')}
      onRefresh={refetch}
      refreshing={isFetching}
      pagination={
        <ListPagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={pagination.total}
          totalPages={pagination.totalPages}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      }
      actions={
        <button
          onClick={() => (showForm ? closeForm() : openForm())}
          aria-expanded={showForm}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
        >
          <Plus size={14} aria-hidden="true" />
          {t('inventory.transfer.create')}
        </button>
      }
    >
      {isError && (
        <ReadErrorAlert
          error={error}
          onRetry={() => void refetch()}
          retrying={isFetching}
          className="mb-3"
        />
      )}
      {!(isError && (transfers?.length ?? 0) === 0) && (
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
          emptyMessage={t('inventory.transfer.empty')}
          emptyActionLabel={t('inventory.transfer.create')}
          emptyAction={openForm}
        />
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={
          confirm?.action === 'dispatch'
            ? t('inventory.transfer.dispatchTitle')
            : confirm?.action === 'receive'
              ? t('inventory.transfer.receiveTitle')
              : t('inventory.transfer.cancelTitle')
        }
        size="sm"
      >
        <p className="text-sm text-text-secondary">
          {confirm?.action === 'dispatch'
            ? t('inventory.transfer.dispatchConfirm')
                .replace('{quantity}', String(confirm.transfer.quantity))
                .replace('{product}', productName(confirm.transfer.productId))
            : confirm?.action === 'receive'
              ? t('inventory.transfer.receiveConfirm')
                  .replace('{quantity}', String(pendingQuantity(confirm.transfer)))
                  .replace('{product}', productName(confirm.transfer.productId))
              : t('inventory.transfer.cancelConfirm')}
        </p>
        {confirm?.action === 'receive' && (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="receive-quantity" className="mb-1 block text-xs text-text-secondary">
                {t('inventory.transfer.receiveQuantity')}
              </label>
              <input
                id="receive-quantity"
                type="number"
                min="0"
                max={pendingQuantity(confirm.transfer)}
                step="0.01"
                value={receiveQuantity}
                onChange={(event) => {
                  setReceiveQuantity(event.target.value);
                  setConfirmError('');
                }}
                className={controlClass}
              />
            </div>
            {Number(receiveQuantity) < pendingQuantity(confirm.transfer) && (
              <Switch isSelected={closeShortage} onChange={setCloseShortage}>
                <Switch.Content className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <span>{t('inventory.transfer.closeShortage')}</span>
                </Switch.Content>
              </Switch>
            )}
            {confirmError && (
              <p role="alert" className="text-xs text-error">
                {confirmError}
              </p>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirm(null)}
            className="rounded-lg px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={
              dispatchMutation.isPending || receiveMutation.isPending || cancelMutation.isPending
            }
            className={`rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              confirm?.action === 'cancel' ? 'bg-error' : 'bg-accent hover:bg-accent-hover'
            }`}
          >
            {confirm?.action === 'dispatch'
              ? t('inventory.transfer.dispatch')
              : confirm?.action === 'receive'
                ? t('inventory.transfer.receive')
                : t('inventory.transfer.cancelAction')}
          </button>
        </div>
      </Modal>

      <Drawer.Root
        isOpen={showForm}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
      >
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[520px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('inventory.transfer.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              {showForm && <TransferCreateForm preselection={preselection} onClose={closeForm} />}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </ListPage>
  );
}
