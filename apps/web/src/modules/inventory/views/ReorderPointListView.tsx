import {
  Drawer,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownPopover,
  DropdownTrigger,
} from '@heroui/react';
import { useForm } from '@tanstack/react-form';
import { ArrowRightLeft, Plus, RefreshCw, ShoppingCart, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { Modal } from '@/core/components/Modal';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { toastService } from '@/core/services/toast-service';
import {
  applyServerErrors,
  clearServerErrors,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  reorderPointFormSchema,
  type ReorderPointFormValues,
} from '@/shared/validation/reorder-point';

import { useInventoryProducts } from '../hooks/useInventoryList';
import {
  useDeleteReorderPoint,
  useLowStock,
  useReplenishmentAdvice,
  useReorderPoints,
  useSetReorderPoint,
  type LowStockRow,
  type ReplenishmentAdvice,
  type ReorderPoint,
} from '../hooks/useReorderPoints';
import { useCreateTransfer, type CreateTransferInput } from '../hooks/useTransfers';
import { useWarehouses } from '../hooks/useWarehouses';

type ReplenishAction = 'transfer' | 'buy';
type ReviewMode = 'transfer' | 'buy';

type BulkTransferLine = CreateTransferInput & {
  productName: string;
  productSku: string;
  fromWarehouseName: string;
};

type BulkTransferGroup = {
  warehouseId: string;
  warehouseName: string;
  lines: BulkTransferLine[];
};

type BulkBuyLine = {
  productId: string;
  productSku: string;
  productName: string;
  quantity: number;
  warehouseId: string;
};

type BulkBuyGroup = {
  supplierId: string | null;
  lines: BulkBuyLine[];
};

type ReplenishMenuProps = {
  alert: LowStockRow;
  labels: { replenish: string; transfer: string; buy: string };
  onReplenish: (action: ReplenishAction, alert: LowStockRow) => void;
};

function ReplenishMenu({ alert, labels, onReplenish }: ReplenishMenuProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dropdown isOpen={isOpen} onOpenChange={setIsOpen}>
      <DropdownTrigger
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        aria-label={labels.replenish}
      >
        <RefreshCw size={13} aria-hidden="true" />
        {labels.replenish}
      </DropdownTrigger>
      <DropdownPopover
        placement="bottom end"
        className="border border-border bg-overlay text-text-primary"
      >
        <DropdownMenu
          aria-label={labels.replenish}
          onAction={(key) => {
            setIsOpen(false);
            onReplenish(key as ReplenishAction, alert);
          }}
        >
          <DropdownItem
            id="transfer"
            key="transfer"
            textValue={labels.transfer}
            className="gap-2 text-text-primary data-[focus=true]:bg-surface-hover data-[hovered=true]:bg-surface-hover data-[hovered=true]:text-text-primary"
          >
            <ArrowRightLeft size={14} aria-hidden="true" />
            {labels.transfer}
          </DropdownItem>
          <DropdownItem
            id="buy"
            key="buy"
            textValue={labels.buy}
            className="gap-2 text-text-primary data-[focus=true]:bg-surface-hover data-[hovered=true]:bg-surface-hover data-[hovered=true]:text-text-primary"
          >
            <ShoppingCart size={14} aria-hidden="true" />
            {labels.buy}
          </DropdownItem>
        </DropdownMenu>
      </DropdownPopover>
    </Dropdown>
  );
}

export function ReorderPointListView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: products = [] } = useInventoryProducts();
  const { data: warehouses } = useWarehouses();
  const { data: reorderPoints = [], isLoading, refetch, isFetching } = useReorderPoints();
  const {
    data: lowStock = [],
    isLoading: lowStockLoading,
    isError: lowStockError,
    refetch: refetchLowStock,
  } = useLowStock();
  const { data: replenishmentAdvice = [], refetch: refetchAdvice } = useReplenishmentAdvice();
  const setReorderPoint = useSetReorderPoint();
  const deleteReorderPoint = useDeleteReorderPoint();

  const createTransfer = useCreateTransfer();
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReorderPoint | null>(null);
  const [serverError, setServerError] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [reviewMode, setReviewMode] = useState<ReviewMode | null>(null);

  const focusProductId = searchParams.get('productId');
  const focusSku = searchParams.get('sku');
  const focusLowStock = searchParams.get('focus') === 'low-stock';
  const lowStockSectionRef = useRef<HTMLElement | null>(null);
  const focusAppliedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!lowStock.length) return;
    if (!focusLowStock && !focusProductId && !focusSku) return;
    const marker = `${focusLowStock ? 'low-stock' : ''}|${focusProductId ?? ''}|${focusSku ?? ''}`;
    if (focusAppliedRef.current === marker) return;
    focusAppliedRef.current = marker;

    if (focusProductId || focusSku) {
      const keys = lowStock
        .filter((row) => {
          if (focusProductId && row.productId === focusProductId) return true;
          if (!focusSku) return false;
          const rowSku =
            row.productSku ?? products.find((product) => product.id === row.productId)?.sku;
          return rowSku === focusSku;
        })
        .map((row) => `${row.productId}:${row.warehouseId}`);
      if (keys.length) setSelectedKeys(keys);
    }

    lowStockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    lowStockSectionRef.current?.focus();
  }, [focusLowStock, focusProductId, focusSku, lowStock, products]);

  const form = useForm({
    defaultValues: {
      productId: '',
      warehouseId: '',
      minQuantity: '0',
      maxQuantity: '',
    } satisfies ReorderPointFormValues,
    validators: { onSubmit: reorderPointFormSchema },
    onSubmit: async ({ value }) => {
      if (setReorderPoint.isPending) return;
      setServerError('');
      try {
        await setReorderPoint.mutateAsync({
          productId: value.productId,
          warehouseId: value.warehouseId,
          minQuantity: Number(value.minQuantity) || 0,
          maxQuantity: Number(value.maxQuantity),
        });
        toastService.success(
          t('inventory.reorderPoint.createSuccessTitle'),
          t('inventory.reorderPoint.createSuccessBody'),
        );
        clearServerErrors(form);
        form.reset();
        setShowForm(false);
      } catch (error) {
        const result = applyServerErrors(form, error);
        const message = resolveServerErrorMessage(
          result,
          t('inventory.reorderPoint.createErrorBody'),
        );
        setServerError(message);
        toastService.error(
          t('inventory.reorderPoint.createErrorTitle'),
          message || t('inventory.reorderPoint.createErrorBody'),
        );
      }
    },
  });

  const productMap = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );
  const warehouseMap = useMemo(
    () => new Map((warehouses ?? []).map((warehouse) => [warehouse.id, warehouse])),
    [warehouses],
  );
  const adviceMap = useMemo(
    () =>
      new Map(
        replenishmentAdvice.map((advice) => [`${advice.productId}:${advice.warehouseId}`, advice]),
      ),
    [replenishmentAdvice],
  );
  const adviceFor = useCallback(
    (alert: LowStockRow): ReplenishmentAdvice | undefined =>
      adviceMap.get(`${alert.productId}:${alert.warehouseId}`),
    [adviceMap],
  );
  const suggestedQuantity = useCallback(
    (alert: LowStockRow) =>
      adviceFor(alert)?.need ??
      alert.suggestedQuantity ??
      Math.max(0, (alert.maxQuantity ?? 0) - alert.currentQuantity),
    [adviceFor],
  );
  const adviceLabel = (advice: ReplenishmentAdvice) => {
    const transferTotal = advice.transfers.reduce((sum, transfer) => sum + transfer.quantity, 0);
    if (advice.action === 'buy') {
      return t('inventory.reorderPoint.replenishAdviceBuy').replace(
        '{quantity}',
        String(advice.buyQuantity),
      );
    }
    if (advice.action === 'transfer') {
      if (advice.transfers.length > 1) {
        return t('inventory.reorderPoint.replenishAdviceTransferMany')
          .replace('{quantity}', String(transferTotal))
          .replace('{count}', String(advice.transfers.length));
      }
      return t('inventory.reorderPoint.replenishAdviceTransfer')
        .replace('{quantity}', String(transferTotal))
        .replace('{warehouse}', advice.transfers[0]?.fromWarehouseName ?? '');
    }
    if (advice.action === 'transfer+buy') {
      return t('inventory.reorderPoint.replenishAdviceMixed')
        .replace('{transferQuantity}', String(transferTotal))
        .replace('{buyQuantity}', String(advice.buyQuantity));
    }
    return '';
  };

  const keyOf = (row: LowStockRow) => `${row.productId}:${row.warehouseId}`;
  const warehouseLabel = (row: LowStockRow) =>
    row.warehouseName ?? warehouseMap.get(row.warehouseId)?.name ?? row.warehouseId;
  const productLabel = (row: LowStockRow) =>
    row.productName ?? productMap.get(row.productId)?.name ?? row.productId;

  const categoryOptions = useMemo(
    () => Array.from(new Set(products.map((product) => product.category).filter(Boolean))).sort(),
    [products],
  );
  const brandOptions = useMemo(
    () => Array.from(new Set(products.map((product) => product.brand).filter(Boolean))).sort(),
    [products],
  );
  const filteredLowStock = useMemo(
    () =>
      lowStock.filter((row) => {
        const product = productMap.get(row.productId);
        return (
          (!categoryFilter || product?.category === categoryFilter) &&
          (!brandFilter || product?.brand === brandFilter)
        );
      }),
    [lowStock, productMap, categoryFilter, brandFilter],
  );
  const groupedLowStock = useMemo(() => {
    const groups = new Map<string, LowStockRow[]>();
    for (const row of filteredLowStock) {
      const rows = groups.get(row.warehouseId) ?? [];
      rows.push(row);
      groups.set(row.warehouseId, rows);
    }
    return Array.from(groups.entries());
  }, [filteredLowStock]);

  const selectedRows = useMemo(
    () => lowStock.filter((row) => selectedKeys.includes(keyOf(row))),
    [lowStock, selectedKeys],
  );
  const selectedWarehouseId = selectedRows[0]?.warehouseId ?? null;
  const isSelected = (row: LowStockRow) => selectedKeys.includes(keyOf(row));

  const toggleRow = (row: LowStockRow) => {
    const key = keyOf(row);
    if (isSelected(row)) {
      setSelectedKeys((previous) => previous.filter((item) => item !== key));
      return;
    }
    setSelectedKeys((previous) =>
      selectedWarehouseId && selectedWarehouseId !== row.warehouseId ? [key] : [...previous, key],
    );
  };

  const toggleGroup = (rows: LowStockRow[]) => {
    if (!rows.length) return;
    const keys = rows.map(keyOf);
    if (keys.every((key) => selectedKeys.includes(key))) {
      setSelectedKeys((previous) => previous.filter((key) => !keys.includes(key)));
      return;
    }
    const warehouseId = rows[0].warehouseId;
    setSelectedKeys((previous) =>
      selectedWarehouseId && selectedWarehouseId !== warehouseId
        ? keys
        : [...new Set([...previous, ...keys])],
    );
  };

  const transferGroups = useMemo(() => {
    const groups = new Map<string, BulkTransferGroup>();
    for (const row of selectedRows) {
      const product = productMap.get(row.productId);
      for (const transfer of adviceFor(row)?.transfers ?? []) {
        const warehouseName =
          transfer.fromWarehouseName ??
          warehouseMap.get(transfer.fromWarehouseId)?.name ??
          transfer.fromWarehouseId;
        const group = groups.get(transfer.fromWarehouseId) ?? {
          warehouseId: transfer.fromWarehouseId,
          warehouseName,
          lines: [],
        };
        group.lines.push({
          productId: row.productId,
          fromWarehouseId: transfer.fromWarehouseId,
          toWarehouseId: row.warehouseId,
          quantity: transfer.quantity,
          productName: product?.name ?? row.productName ?? row.productId,
          productSku: row.productSku ?? product?.sku ?? '',
          fromWarehouseName: warehouseName,
        });
        groups.set(transfer.fromWarehouseId, group);
      }
    }
    return Array.from(groups.values());
  }, [selectedRows, adviceFor, productMap, warehouseMap]);

  const buyGroups = useMemo(() => {
    const groups = new Map<string, BulkBuyGroup>();
    for (const row of selectedRows) {
      const advice = adviceFor(row);
      const quantity = advice ? advice.buyQuantity : suggestedQuantity(row);
      if (quantity <= 0) continue;
      const product = productMap.get(row.productId);
      const supplierId = product?.primarySupplierId ?? product?.supplierId ?? null;
      const key = supplierId ?? 'none';
      const group = groups.get(key) ?? { supplierId, lines: [] };
      group.lines.push({
        productId: row.productId,
        productSku: row.productSku ?? product?.sku ?? '',
        productName: product?.name ?? row.productName ?? row.productId,
        quantity,
        warehouseId: row.warehouseId,
      });
      groups.set(key, group);
    }
    return Array.from(groups.values()).sort((a, b) =>
      (a.supplierId ?? '').localeCompare(b.supplierId ?? ''),
    );
  }, [selectedRows, adviceFor, suggestedQuantity, productMap]);

  const submitBulkTransfers = async () => {
    const lines = transferGroups.flatMap((group) => group.lines);
    if (!lines.length) return;
    let failures = 0;
    for (const line of lines) {
      try {
        await createTransfer.mutateAsync({
          productId: line.productId,
          fromWarehouseId: line.fromWarehouseId,
          toWarehouseId: line.toWarehouseId,
          quantity: line.quantity,
        });
      } catch {
        failures += 1;
      }
    }
    if (failures) {
      toastService.error(t('inventory.reorderPoint.bulkTransferPartialError'), '');
    } else {
      toastService.success(
        t('inventory.reorderPoint.bulkTransferSuccessTitle'),
        t('inventory.reorderPoint.bulkTransferSuccessBody').replace(
          '{count}',
          String(lines.length),
        ),
      );
    }
    setReviewMode(null);
    await Promise.all([refetch(), refetchLowStock(), refetchAdvice()]);
  };

  const openSupplierOrder = (group: BulkBuyGroup) => {
    const firstLine = group.lines[0];
    if (!firstLine) return;
    const items = group.lines.map(({ productId, quantity, warehouseId }) => ({
      productId,
      quantity,
      warehouseId,
    }));
    const params = new URLSearchParams({ items: JSON.stringify(items) });
    if (group.supplierId) params.set('supplierId', group.supplierId);
    params.set('warehouseId', firstLine.warehouseId);
    if (firstLine.productSku) params.set('sku', firstLine.productSku);
    navigate(`/purchasing/new?${params}`);
    setReviewMode(null);
  };

  const replenish = (action: 'transfer' | 'buy', alert: LowStockRow) => {
    const product = productMap.get(alert.productId);
    const advice = adviceFor(alert);
    const preferredTransfer = advice?.transfers[0];

    if (action === 'transfer') {
      const params = new URLSearchParams({
        productId: alert.productId,
        destinationWarehouseId: alert.warehouseId,
        quantity: String(preferredTransfer?.quantity ?? suggestedQuantity(alert)),
      });
      if (preferredTransfer) params.set('sourceWarehouseId', preferredTransfer.fromWarehouseId);
      navigate(`/inventory/transfers?${params}`);
      return;
    }

    const buyQuantity =
      advice && advice.buyQuantity > 0 ? advice.buyQuantity : suggestedQuantity(alert);
    const params = new URLSearchParams({
      sku: alert.productSku ?? product?.sku ?? '',
      productId: alert.productId,
      quantity: String(buyQuantity),
      warehouseId: alert.warehouseId,
    });
    if (product?.primarySupplierId) {
      params.set('supplierId', product.primarySupplierId);
    }
    navigate(`/purchasing/new?${params}`);
  };

  const openForm = () => {
    setServerError('');
    clearServerErrors(form);
    form.reset();
    setShowForm(true);
  };

  const closeForm = () => {
    setServerError('');
    form.reset();
    setShowForm(false);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteReorderPoint.mutateAsync(deleteTarget.id);
      toastService.success(t('inventory.reorderPoint.deleteSuccessTitle'), '');
      setDeleteTarget(null);
    } catch {
      toastService.error(t('inventory.reorderPoint.deleteErrorTitle'), t('common.saveUnconfirmed'));
      setDeleteTarget(null);
    }
  };

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return reorderPoints;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...reorderPoints].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [reorderPoints, sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<ReorderPoint>[] = [
    {
      key: 'productId',
      label: t('inventory.reorderPoint.product'),
      sortable: true,
      render: (_v, row) => {
        const product = productMap.get(row.productId);
        return (
          <div>
            <div className="font-medium text-text-primary">{product?.name ?? row.productId}</div>
            {product?.sku && <div className="text-xs text-text-secondary">{product.sku}</div>}
          </div>
        );
      },
    },
    {
      key: 'warehouseId',
      label: t('inventory.reorderPoint.warehouse'),
      render: (_v, row) => warehouseMap.get(row.warehouseId)?.name ?? row.warehouseId,
    },
    {
      key: 'minQuantity',
      label: t('inventory.reorderPoint.minimum'),
      width: 100,
      align: 'right',
      sortable: true,
      render: (value) => <span className="font-mono tabular-nums">{String(value)}</span>,
    },
    {
      key: 'maxQuantity',
      label: t('inventory.reorderPoint.maximum'),
      width: 100,
      align: 'right',
      sortable: true,
      render: (value) => <span className="font-mono tabular-nums">{String(value)}</span>,
    },
    {
      key: 'createdAt',
      label: t('inventory.reorderPoint.createdAt'),
      width: 130,
      render: (v) => new Date(v as string).toLocaleDateString(),
    },
    {
      key: 'actions',
      label: '',
      width: 60,
      align: 'right',
      render: (_v, row) => (
        <button
          type="button"
          onClick={() => setDeleteTarget(row)}
          aria-label={t('inventory.reorderPoint.delete')}
          className="rounded-md p-1.5 text-text-secondary hover:bg-error/10 hover:text-error"
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const noOptions = !products.length || !(warehouses ?? []).length;
  const noOptionsReason = !products.length
    ? t('inventory.reorderPoint.noProducts')
    : !(warehouses ?? []).length
      ? t('inventory.reorderPoint.noWarehouses')
      : undefined;

  return (
    <>
      <ListPage
        title={t('inventory.reorderPoints')}
        subtitle={t('inventory.reorderPoint.subtitle')}
        contentPadding={false}
        contentClassName="m-6 overflow-y-auto"
        onRefresh={() => {
          void refetch();
          void refetchLowStock();
          void refetchAdvice();
        }}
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
          <>
            {lowStockError ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-error/10 px-2.5 py-1 text-xs font-semibold text-error">
                <span>{t('inventory.reorderPoint.lowStockError')}</span>
                <button type="button" onClick={() => void refetchLowStock()} className="underline">
                  {t('common.retry')}
                </button>
              </span>
            ) : (
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  lowStockLoading
                    ? 'bg-surface text-text-secondary'
                    : lowStock.length
                      ? 'bg-warning/10 text-warning'
                      : 'bg-success/10 text-success'
                }`}
              >
                {lowStockLoading
                  ? t('inventory.reorderPoint.lowStockLoading')
                  : lowStock.length
                    ? t('inventory.reorderPoint.lowStock').replace(
                        '{count}',
                        String(lowStock.length),
                      )
                    : t('inventory.reorderPoint.lowStockNone')}
              </span>
            )}
            <button
              onClick={openForm}
              disabled={noOptions}
              title={noOptionsReason}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus size={14} aria-hidden="true" />
              {t('inventory.reorderPoint.create')}
            </button>
          </>
        }
      >
        {!!lowStock.length && (
          <section
            ref={lowStockSectionRef}
            tabIndex={-1}
            aria-labelledby="low-stock-title"
            className="mb-4 shrink-0 rounded-xl border border-warning/30 bg-warning/5 outline-none"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/20 px-4 py-2">
              <h2
                id="low-stock-title"
                className="text-xs font-semibold uppercase tracking-wide text-warning"
              >
                {t('inventory.reorderPoint.lowStockTitle')}
              </h2>
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
                {t('inventory.reorderPoint.lowStockBadge')}
              </span>
            </div>
            <p className="border-b border-warning/10 px-4 py-2 text-xs text-text-secondary">
              {t('inventory.reorderPoint.lowStockDescription')}
            </p>
            {selectedRows.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-warning/10 bg-accent/5 px-4 py-2 text-xs">
                <span className="font-semibold text-text-primary">
                  {t('inventory.reorderPoint.selectedSummary')
                    .replace('{count}', String(selectedRows.length))
                    .replace('{warehouse}', selectedRows[0] ? warehouseLabel(selectedRows[0]) : '')}
                </span>
                <span className="text-text-secondary">
                  {t('inventory.reorderPoint.bulkSelectionHint')}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!transferGroups.length || createTransfer.isPending}
                    onClick={() => setReviewMode('transfer')}
                    className="rounded-lg border border-border bg-overlay px-2.5 py-1 font-semibold text-text-primary hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('inventory.reorderPoint.bulkTransfer')}
                  </button>
                  <button
                    type="button"
                    disabled={!buyGroups.length}
                    onClick={() => setReviewMode('buy')}
                    className="rounded-lg bg-accent px-2.5 py-1 font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('inventory.reorderPoint.bulkBuy')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedKeys([])}
                    className="rounded-lg px-2 py-1 text-text-secondary hover:text-text-primary"
                  >
                    {t('inventory.reorderPoint.clearSelection')}
                  </button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 border-b border-warning/10 px-4 py-2 text-xs text-text-secondary">
              <label className="flex items-center gap-1.5">
                <span>{t('inventory.reorderPoint.filterCategory')}:</span>
                <select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  className="rounded-md border border-border bg-overlay px-2 py-1 text-text-primary"
                >
                  <option value="">{t('inventory.reorderPoint.filterAll')}</option>
                  {categoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <span>{t('inventory.reorderPoint.filterBrand')}:</span>
                <select
                  value={brandFilter}
                  onChange={(event) => setBrandFilter(event.target.value)}
                  className="rounded-md border border-border bg-overlay px-2 py-1 text-text-primary"
                >
                  <option value="">{t('inventory.reorderPoint.filterAll')}</option>
                  {brandOptions.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {groupedLowStock.map(([warehouseId, rows]) => {
              const warehouseName = warehouseLabel(rows[0]);
              const allSelected = rows.every(isSelected);
              return (
                <div key={warehouseId} className="border-b border-warning/10 last:border-b-0">
                  <div className="flex items-center gap-2 bg-surface/40 px-4 py-2 text-xs">
                    <span className="font-semibold text-text-primary">{warehouseName}</span>
                    <span className="rounded-full bg-warning/10 px-2 py-0.5 font-semibold text-warning">
                      {rows.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleGroup(rows)}
                      className="ml-auto font-semibold text-accent hover:underline"
                    >
                      {allSelected
                        ? t('inventory.reorderPoint.clearSelection')
                        : t('inventory.reorderPoint.selectAll')}
                    </button>
                  </div>
                  <ul className="divide-y divide-warning/10">
                    {rows.map((row) => {
                      const advice = adviceFor(row);
                      return (
                        <li
                          key={keyOf(row)}
                          className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={isSelected(row)}
                            onChange={() => toggleRow(row)}
                            aria-label={t('inventory.reorderPoint.selectRow')
                              .replace('{product}', productLabel(row))
                              .replace('{warehouse}', warehouseName)}
                            className="h-4 w-4 rounded border-border accent-accent"
                          />
                          <span className="min-w-0 flex-1 font-medium text-text-primary">
                            {productLabel(row)}
                            {row.productSku && (
                              <span className="ml-2 font-mono text-text-secondary">
                                {row.productSku}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums text-text-secondary">
                            {t('inventory.reorderPoint.lowStockCurrent')}:{' '}
                            <strong className="text-text-primary">{row.currentQuantity}</strong>
                          </span>
                          <span className="tabular-nums text-text-secondary">
                            {t('inventory.reorderPoint.minimum')}: {row.minQuantity}
                          </span>
                          <span className="rounded-full bg-warning/10 px-2 py-0.5 font-semibold tabular-nums text-warning">
                            {t('inventory.reorderPoint.lowStockSuggest')}: {suggestedQuantity(row)}
                          </span>
                          {advice && adviceLabel(advice) && (
                            <span className="w-full rounded-md bg-surface px-2 py-1 text-[11px] text-text-secondary">
                              {t('inventory.reorderPoint.replenishRecommended')}:{' '}
                              {adviceLabel(advice)}
                            </span>
                          )}
                          <ReplenishMenu
                            alert={row}
                            labels={{
                              replenish: t('inventory.reorderPoint.replenish'),
                              transfer: t('inventory.reorderPoint.replenishTransfer'),
                              buy: t('inventory.reorderPoint.replenishBuy'),
                            }}
                            onReplenish={replenish}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        <section aria-labelledby="reorder-rules-title" className="flex min-h-0 flex-col">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 id="reorder-rules-title" className="text-sm font-semibold text-text-primary">
                  {t('inventory.reorderPoint.rulesTitle')}
                </h2>
                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
                  {t('inventory.reorderPoint.rulesBadge')}
                </span>
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                {t('inventory.reorderPoint.rulesDescription')}
              </p>
            </div>
            <span className="text-xs font-medium text-text-secondary">
              {t('inventory.reorderPoint.rulesCount').replace('{count}', String(pagination.total))}
            </span>
          </div>
          <VirtualGrid
            data={pagination.pageItems}
            onSort={(col, dir) => {
              setSortColumn(String(col));
              setSortDirection(dir);
            }}
            sortColumn={sortColumn ?? undefined}
            sortDirection={sortDirection}
            columns={columns}
            scrollable={false}
            loading={isLoading}
            emptyMessage={noOptionsReason ?? t('inventory.reorderPoint.empty')}
            emptyActionLabel={noOptions ? undefined : t('inventory.reorderPoint.create')}
            emptyAction={noOptions ? undefined : openForm}
          />
        </section>
      </ListPage>

      <Drawer.Root
        isOpen={showForm}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
      >
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog
              aria-label={t('inventory.reorderPoint.create')}
              className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[480px]"
            >
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('inventory.reorderPoint.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={18} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void form.handleSubmit();
                  }}
                  className="space-y-4"
                >
                  <FormSelect
                    form={form}
                    name="productId"
                    label={t('inventory.reorderPoint.product')}
                    placeholder={`-- ${t('common.select')} --`}
                    options={products.map((product) => ({
                      value: product.id,
                      label: `${product.sku} · ${product.name}`,
                    }))}
                    required
                  />
                  <FormSelect
                    form={form}
                    name="warehouseId"
                    label={t('inventory.reorderPoint.warehouse')}
                    placeholder={`-- ${t('common.select')} --`}
                    options={(warehouses ?? []).map((warehouse) => ({
                      value: warehouse.id,
                      label: warehouse.name,
                    }))}
                    required
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <FormInput
                      form={form}
                      name="minQuantity"
                      label={t('inventory.reorderPoint.minimum')}
                      description={t('inventory.reorderPoint.minHint')}
                      inputMode="decimal"
                    />
                    <FormInput
                      form={form}
                      name="maxQuantity"
                      label={t('inventory.reorderPoint.maximum')}
                      description={t('inventory.reorderPoint.maxHint')}
                      inputMode="decimal"
                      required
                    />
                  </div>
                  {serverError && (
                    <p role="alert" className="text-sm text-error">
                      {serverError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={closeForm}
                      className="rounded-lg border border-border px-4 py-2 text-sm"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={setReorderPoint.isPending}
                      className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                    >
                      {t('inventory.reorderPoint.save')}
                    </button>
                  </div>
                </form>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>

      <Modal
        open={reviewMode === 'transfer'}
        onClose={() => setReviewMode(null)}
        title={t('inventory.reorderPoint.bulkReviewTitle')}
        size="lg"
      >
        <h3 className="mb-3 text-sm font-semibold text-text-primary">
          {t('inventory.reorderPoint.bulkTransferReview')}
        </h3>
        <div className="space-y-4">
          {transferGroups.map((group) => (
            <div key={group.warehouseId} className="rounded-lg border border-border p-3">
              <h4 className="mb-2 text-xs font-semibold text-text-primary">
                {t('inventory.reorderPoint.bulkFromWarehouse').replace(
                  '{warehouse}',
                  group.warehouseName,
                )}
              </h4>
              <ul className="space-y-1 text-xs text-text-secondary">
                {group.lines.map((line) => (
                  <li
                    key={`${line.productId}:${line.fromWarehouseId}`}
                    className="flex justify-between gap-3"
                  >
                    <span>
                      {line.productSku} {line.productName}
                    </span>
                    <span className="font-mono tabular-nums text-text-primary">
                      {line.quantity}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setReviewMode(null)}
            className="rounded-lg border border-border px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={createTransfer.isPending}
            onClick={() => void submitBulkTransfers()}
            className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            {t('inventory.reorderPoint.bulkCreateTransfers')}
          </button>
        </div>
      </Modal>

      <Modal
        open={reviewMode === 'buy'}
        onClose={() => setReviewMode(null)}
        title={t('inventory.reorderPoint.bulkReviewTitle')}
        size="lg"
      >
        <h3 className="mb-3 text-sm font-semibold text-text-primary">
          {t('inventory.reorderPoint.bulkBuyReview')}
        </h3>
        <div className="space-y-4">
          {buyGroups.map((group) => (
            <div key={group.supplierId ?? 'none'} className="rounded-lg border border-border p-3">
              <h4 className="mb-2 text-xs font-semibold text-text-primary">
                {t('inventory.reorderPoint.bulkBySupplier').replace(
                  '{supplier}',
                  group.supplierId ?? t('inventory.reorderPoint.bulkNoSupplier'),
                )}
              </h4>
              <ul className="space-y-1 text-xs text-text-secondary">
                {group.lines.map((line) => (
                  <li key={line.productId} className="flex justify-between gap-3">
                    <span>
                      {line.productSku} {line.productName}
                    </span>
                    <span className="font-mono tabular-nums text-text-primary">
                      {line.quantity}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => openSupplierOrder(group)}
                  className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
                >
                  {t('inventory.reorderPoint.bulkOpenOrder')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t('inventory.reorderPoint.delete')}
        size="sm"
      >
        <p className="text-sm text-text-secondary">
          {t('inventory.reorderPoint.deleteConfirm')
            .replace(
              '{product}',
              deleteTarget
                ? (productMap.get(deleteTarget.productId)?.name ?? deleteTarget.productId)
                : '',
            )
            .replace(
              '{warehouse}',
              deleteTarget
                ? (warehouseMap.get(deleteTarget.warehouseId)?.name ?? deleteTarget.warehouseId)
                : '',
            )}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-lg px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void confirmDelete()}
            disabled={deleteReorderPoint.isPending}
            className="rounded-lg bg-error px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {t('common.delete')}
          </button>
        </div>
      </Modal>
    </>
  );
}
