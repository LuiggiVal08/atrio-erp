import { Drawer } from '@heroui/react';
import { useIsMutating } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { usePermission } from '@/core/auth/usePermission';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { Tabs } from '@/core/components/Tabs';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { toastService } from '@/core/services/toast-service';
import { useTenantStore } from '@/core/tenant/store';
import { usePagination } from '@/shared/hooks/usePagination';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import { StockAdjustmentForm } from '../components/StockAdjustmentForm';
import { useBranches } from '../hooks/useBranches';
import { useInventoryProducts } from '../hooks/useInventoryList';
import {
  useAllStockLots,
  useAllStockMovements,
  useStockBalances,
  useStockLot,
  type StockBalance,
  type StockLot,
  type StockLotExpirationStatus,
} from '../hooks/useStockMovements';
import { useWarehouses } from '../hooks/useWarehouses';

const LOT_EXPIRATION_STATUS_KEYS: Record<StockLotExpirationStatus, string> = {
  ACTIVE: 'inventory.stockView.statusActive',
  EXPIRING: 'inventory.stockView.statusExpiring',
  EXPIRED: 'inventory.stockView.statusExpired',
  NO_EXPIRATION: 'inventory.stockView.statusNoExpiration',
};

const LOT_EXPIRATION_STATUSES: readonly StockLotExpirationStatus[] = [
  'ACTIVE',
  'EXPIRING',
  'EXPIRED',
  'NO_EXPIRATION',
];

export function StockMovementsView() {
  const { t, locale } = useTranslation();
  const [params] = useSearchParams();
  const initialTab = params.get('tab');
  const [tab, setTab] = useState<'balances' | 'movements' | 'lots'>(
    initialTab === 'movements' || initialTab === 'lots' ? initialTab : 'balances',
  );
  const [branchId, setBranchId] = useState('');
  const [warehouseId, setWarehouseId] = useState(params.get('warehouseId') ?? '');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const productId = params.get('productId') ?? '';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [adjusting, setAdjusting] = useState<StockBalance | null>(null);
  const [showAdjustment, setShowAdjustment] = useState(false);
  const [expirationStatus, setExpirationStatus] = useState<StockLotExpirationStatus | ''>('');
  const [selectedLotId, setSelectedLotId] = useState('');
  const canAdjust = usePermission('inventory:stock:adjust');
  const productsQuery = useInventoryProducts();

  const tenantId = useTenantStore((state) => state.activeTenantId);
  const savingAdjustment = useIsMutating({ mutationKey: ['stock-adjustment', tenantId] }) > 0;
  const currency = useReferenceCurrency();
  const formatMoneyValue = useMemo(
    () => (value: number) => formatMoney(value, currency),
    [currency],
  );
  const formatNumber = useMemo(
    () => (value: number) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(value),
    [locale],
  );
  const formatUnit = (unit?: string | null) => {
    const value = unit || 'unidad';
    const translated = t(`inventory.units.${value}`);
    return translated === `inventory.units.${value}` ? value : translated;
  };

  const { data: branches } = useBranches();
  const { data: warehouses } = useWarehouses();
  const {
    data: balances = [],
    isLoading: loadingBalances,
    refetch: refetchBalances,
    isFetching: isFetchingBalances,
    isError: balancesError,
  } = useStockBalances();
  const {
    data: movementPage,
    isLoading: loadingMovements,
    refetch: refetchMovements,
    isFetching: isFetchingMovements,
    isError: movementsError,
  } = useAllStockMovements({
    page,
    pageSize,
    search: deferredSearch || undefined,
    warehouseId: warehouseId || undefined,
    branchId: branchId || undefined,
    productId: productId || undefined,
    dateFrom: from || undefined,
    dateTo: to || undefined,
  });
  const {
    data: lotPage,
    isLoading: loadingLots,
    refetch: refetchLots,
    isFetching: isFetchingLots,
    isError: lotsError,
  } = useAllStockLots({
    page,
    pageSize,
    search: deferredSearch || undefined,
    warehouseId: warehouseId || undefined,
    branchId: branchId || undefined,
    productId: productId || undefined,
    expirationStatus: expirationStatus || undefined,
    expiringWithinDays: expirationStatus === 'EXPIRING' ? 30 : undefined,
  });
  const { data: selectedLot, isLoading: loadingSelectedLot } = useStockLot(selectedLotId);
  const movements = movementPage?.items ?? [];
  const lots = lotPage?.items ?? [];
  const activeError =
    tab === 'balances' ? balancesError : tab === 'lots' ? lotsError : movementsError;
  const showGrid =
    !activeError ||
    (tab === 'balances' ? balances.length : tab === 'lots' ? lots.length : movements.length) > 0;

  const warehouseOptions = (warehouses ?? []).filter(
    (warehouse) => !branchId || warehouse.branchId === branchId,
  );

  const filteredBalances = balances.filter((row) => {
    const matchesWarehouse = !warehouseId || row.warehouseId === warehouseId;
    const matchesBranch = !branchId || row.warehouse.branchId === branchId;
    const needle = search.trim().toLowerCase();
    const matchesSearch =
      !needle ||
      row.product.name.toLowerCase().includes(needle) ||
      row.product.sku.toLowerCase().includes(needle);
    return (
      matchesWarehouse &&
      matchesBranch &&
      matchesSearch &&
      (!productId || row.productId === productId)
    );
  });

  const filterKey = `${tenantId}|${branchId}|${warehouseId}|${search}|${productId}`;
  const balancePagination = usePagination(filteredBalances, {
    resetKey: `${filterKey}|balances`,
  });
  const movementPagination = {
    page,
    pageSize,
    total: movementPage?.total ?? 0,
    totalPages: Math.max(1, Math.ceil((movementPage?.total ?? 0) / pageSize)),
    pageItems: movements,
    setPage,
    setPageSize: (size: number) => {
      setPageSize(size);
      setPage(1);
    },
  };
  const lotPagination = {
    page,
    pageSize,
    total: lotPage?.total ?? 0,
    totalPages: Math.max(1, Math.ceil((lotPage?.total ?? 0) / pageSize)),
    pageItems: lots,
    setPage,
    setPageSize: (size: number) => {
      setPageSize(size);
      setPage(1);
    },
  };
  const activePagination =
    tab === 'balances' ? balancePagination : tab === 'lots' ? lotPagination : movementPagination;

  const balanceColumns: GridColumn<StockBalance>[] = [
    {
      key: 'product',
      label: t('inventory.stockView.product'),
      sortable: true,
      render: (_v, row) => (
        <div>
          <div className="font-medium text-text-primary">{row.product.name}</div>
          <div className="text-xs text-text-secondary">{row.product.sku}</div>
        </div>
      ),
    },
    {
      key: 'warehouse',
      label: t('inventory.stockView.warehouse'),
      sortable: true,
      render: (_v, row) => (
        <div>
          <div className="font-medium">{row.warehouse.name}</div>
          <div className="text-xs text-text-secondary">{row.warehouse.code || '—'}</div>
        </div>
      ),
    },
    {
      key: 'quantity',
      label: t('inventory.stockView.quantity'),
      width: 110,
      align: 'right',
      render: (value, row) => {
        const quantity = Number(value);
        const low = quantity <= Number(row.product.minStock ?? 0);
        const over = row.product.maxStock != null && quantity > Number(row.product.maxStock);
        return (
          <span
            className={`font-mono tabular-nums ${
              low
                ? 'font-semibold text-error'
                : over
                  ? 'font-semibold text-warning'
                  : 'font-semibold text-text-primary'
            }`}
          >
            {formatNumber(quantity)}{' '}
            <span className="font-sans font-normal text-text-secondary">
              {formatUnit(row.product.baseUnit)}
            </span>
          </span>
        );
      },
    },
    {
      key: 'committedQuantity',
      label: t('inventory.stockView.committed'),
      width: 110,
      align: 'right',
      render: (_value, row) => (
        <span className="font-mono tabular-nums text-text-secondary">
          {formatNumber(Number(row.committedQuantity ?? 0))}
        </span>
      ),
    },
    {
      key: 'availableQuantity',
      label: t('inventory.stockView.available'),
      width: 110,
      align: 'right',
      render: (_value, row) => {
        const available = Number(row.quantity) - Number(row.committedQuantity ?? 0);
        return (
          <span
            className={`font-mono tabular-nums ${available <= 0 ? 'font-semibold text-error' : 'font-semibold text-text-primary'}`}
          >
            {formatNumber(available)}
          </span>
        );
      },
    },
    {
      key: 'limits',
      label: t('inventory.stockView.limits'),
      width: 160,
      align: 'right',
      render: (_v, row) => (
        <span className="font-mono text-xs tabular-nums text-text-secondary">
          {formatNumber(Number(row.product.minStock ?? 0))} /{' '}
          {row.product.maxStock != null ? formatNumber(Number(row.product.maxStock)) : '—'} /{' '}
          {formatNumber(Number(row.product.reorderPoint ?? 0))}
        </span>
      ),
    },
    {
      key: 'cost',
      label: t('inventory.stockView.totalCost'),
      width: 120,
      align: 'right',
      render: (_v, row) => (
        <span className="font-mono tabular-nums">
          {formatMoneyValue(Number(row.quantity) * Number(row.product.costPrice ?? 0))}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      label: t('inventory.stockView.updatedAt'),
      width: 150,
      render: (value) => new Date(value as string).toLocaleString(locale),
    },
    {
      key: 'actions',
      label: '',
      width: 130,
      align: 'right',
      render: (_v, row) =>
        canAdjust && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setAdjusting(row);
              setShowAdjustment(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:border-accent hover:text-accent"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />{' '}
            {t('inventory.stockView.adjust')}
          </button>
        ),
    },
  ];

  const movementColumns: GridColumn<(typeof movements)[number]>[] = [
    {
      key: 'createdAt',
      label: t('inventory.stockView.date'),
      width: 150,
      render: (value) => new Date(value as string).toLocaleString(locale),
    },
    {
      key: 'product',
      label: t('inventory.stockView.product'),
      render: (_v, row) =>
        `${row.product?.sku ? `${row.product.sku} · ` : ''}${row.product?.name ?? row.productId}`,
    },
    {
      key: 'warehouse',
      label: t('inventory.stockView.warehouse'),
      render: (_v, row) => row.warehouse?.name ?? row.warehouseId,
    },
    {
      key: 'type',
      label: t('inventory.stockView.type'),
      width: 120,
      render: (value) => {
        const isIn = value === 'in';
        return (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${isIn ? 'bg-success/10 text-success' : 'bg-error/10 text-error'}`}
          >
            {isIn ? (
              <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            )}
            {isIn
              ? t('inventory.stockView.entry')
              : value === 'out'
                ? t('inventory.stockView.exit')
                : String(value)}
          </span>
        );
      },
    },
    {
      key: 'quantity',
      label: t('inventory.stockView.amount'),
      width: 100,
      align: 'right',
      render: (value) => (
        <span className="font-mono tabular-nums">{formatNumber(Number(value))}</span>
      ),
    },
    {
      key: 'referenceId',
      label: t('inventory.stockView.reference'),
      render: (value, row) => String(value || row.referenceType || '—'),
    },
    {
      key: 'balanceAfter',
      label: t('inventory.stockView.balance'),
      width: 120,
      align: 'right',
      render: (_v, row) =>
        row.balanceBefore != null && row.balanceAfter != null ? (
          <span className="font-mono tabular-nums">
            {formatNumber(Number(row.balanceBefore))} → {formatNumber(Number(row.balanceAfter))}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'userName',
      label: t('inventory.stockView.user'),
      width: 140,
      render: (value) => String(value || t('inventory.stockView.systemUser')),
    },
  ];

  const lotColumns: GridColumn<StockLot>[] = [
    {
      key: 'lotNumber',
      label: t('inventory.stockView.lotNumber'),
      render: (_v, row) => (
        <div>
          <div className="font-medium text-text-primary">{row.lotNumber ?? '—'}</div>
          <div className="text-xs text-text-secondary">{row.serialNumber ?? ''}</div>
        </div>
      ),
    },
    {
      key: 'product',
      label: t('inventory.stockView.product'),
      render: (_v, row) =>
        `${row.product?.sku ? `${row.product.sku} · ` : ''}${row.product?.name ?? row.productId}`,
    },
    {
      key: 'warehouse',
      label: t('inventory.stockView.warehouse'),
      render: (_v, row) => row.warehouse?.name ?? row.warehouseId,
    },
    {
      key: 'quantity',
      label: t('inventory.stockView.quantity'),
      width: 110,
      align: 'right',
      render: (value) => (
        <span className="font-mono tabular-nums">{formatNumber(Number(value))}</span>
      ),
    },
    {
      key: 'expirationDate',
      label: t('inventory.stockView.expiration'),
      width: 140,
      render: (value, row) => (
        <div>
          <div>{value ? new Date(value as string).toLocaleDateString(locale) : '—'}</div>
          <div
            className={`text-xs font-semibold ${
              row.expirationStatus === 'EXPIRED'
                ? 'text-error'
                : row.expirationStatus === 'EXPIRING'
                  ? 'text-warning'
                  : 'text-text-secondary'
            }`}
          >
            {t(LOT_EXPIRATION_STATUS_KEYS[row.expirationStatus])}
          </div>
        </div>
      ),
    },
    {
      key: 'supplierName',
      label: t('inventory.stockView.supplier'),
      render: (value, row) => String(value || row.supplierId || '—'),
    },
    {
      key: 'purchaseOrderNumber',
      label: t('inventory.stockView.purchaseOrder'),
      render: (value) => String(value || '—'),
    },
    {
      key: 'unitCost',
      label: t('inventory.stockView.unitCost'),
      width: 120,
      align: 'right',
      render: (value, row) =>
        value == null ? '—' : formatMoneyValue(Number(value)) + ` ${row.currency ?? ''}`,
    },
  ];

  const emptyMessage =
    search.trim() || branchId || warehouseId || expirationStatus
      ? tab === 'balances'
        ? t('inventory.stockView.noMatchBalances')
        : tab === 'lots'
          ? t('inventory.stockView.noMatchLots')
          : t('inventory.stockView.noMatchMovements')
      : tab === 'balances'
        ? t('inventory.stockView.emptyBalances')
        : tab === 'lots'
          ? t('inventory.stockView.emptyLots')
          : t('inventory.stockView.emptyMovements');

  return (
    <>
      <ListPage
        title={t('inventory.stockView.title')}
        subtitle={t('inventory.stockView.subtitle')}
        actions={
          canAdjust && (
            <button
              type="button"
              onClick={() => {
                setAdjusting(null);
                setShowAdjustment(true);
              }}
              disabled={!productsQuery.data?.length || !warehouses?.length}
              className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent disabled:opacity-50"
            >
              {t('inventory.stockView.registerStock')}
            </button>
          )
        }
        onRefresh={() => Promise.all([refetchBalances(), refetchMovements(), refetchLots()])}
        refreshing={isFetchingBalances || isFetchingMovements || isFetchingLots}
        pagination={
          showGrid && (
            <ListPagination
              page={activePagination.page}
              pageSize={activePagination.pageSize}
              total={activePagination.total}
              totalPages={activePagination.totalPages}
              onPageChange={activePagination.setPage}
              onPageSizeChange={activePagination.setPageSize}
            />
          )
        }
        toolbar={
          <>
            <Tabs
              items={[
                { id: 'balances', label: t('inventory.stockView.tabBalances') },
                { id: 'lots', label: t('inventory.stockView.tabLots') },
                { id: 'movements', label: t('inventory.stockView.tabMovements') },
              ]}
              value={tab}
              onValueChange={setTab}
              ariaLabel={t('inventory.stockView.title')}
              className="px-6"
            />
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface/40 px-6 py-3">
              <select
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setWarehouseId('');
                  setPage(1);
                }}
                aria-label={t('inventory.stockView.branch')}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
              >
                <option value="">{t('inventory.stockView.allBranches')}</option>
                {(branches ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
              <select
                value={warehouseId}
                onChange={(e) => {
                  setWarehouseId(e.target.value);
                  setPage(1);
                }}
                aria-label={t('inventory.stockView.warehouse')}
                className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
              >
                <option value="">{t('inventory.stockView.allWarehouses')}</option>
                {warehouseOptions.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </option>
                ))}
              </select>
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t('inventory.stockView.searchPlaceholder')}
                aria-label={t('inventory.stockView.searchPlaceholder')}
                className="min-w-52 flex-1 rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
              />
              {tab === 'lots' && (
                <select
                  value={expirationStatus}
                  onChange={(e) => {
                    setExpirationStatus(e.target.value as StockLotExpirationStatus | '');
                    setPage(1);
                  }}
                  aria-label={t('inventory.stockView.expirationStatus')}
                  className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
                >
                  <option value="">{t('inventory.stockView.allStatuses')}</option>
                  {LOT_EXPIRATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(LOT_EXPIRATION_STATUS_KEYS[status])}
                    </option>
                  ))}
                </select>
              )}
              {tab === 'movements' && (
                <>
                  <label className="text-xs">
                    {t('inventory.stockView.fromDate')}
                    <input
                      type="date"
                      value={from}
                      onChange={(event) => {
                        setFrom(event.target.value);
                        setPage(1);
                      }}
                      className="ml-2 rounded-lg border border-border bg-canvas px-3 py-2"
                    />
                  </label>
                  <label className="text-xs">
                    {t('inventory.stockView.toDate')}
                    <input
                      type="date"
                      min={from}
                      value={to}
                      onChange={(event) => {
                        setTo(event.target.value);
                        setPage(1);
                      }}
                      className="ml-2 rounded-lg border border-border bg-canvas px-3 py-2"
                    />
                  </label>
                </>
              )}
            </div>
          </>
        }
      >
        {activeError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 text-sm text-error"
          >
            {t('inventory.stockView.loadError')}
            <button
              type="button"
              onClick={() =>
                void (tab === 'balances'
                  ? refetchBalances()
                  : tab === 'lots'
                    ? refetchLots()
                    : refetchMovements())
              }
              className="rounded-lg border border-border px-3 py-2"
            >
              {t('common.retry')}
            </button>
          </div>
        )}
        {showGrid &&
          (tab === 'balances' ? (
            <VirtualGrid
              columns={balanceColumns}
              data={balancePagination.pageItems}
              loading={loadingBalances}
              emptyMessage={emptyMessage}
            />
          ) : tab === 'lots' ? (
            <VirtualGrid
              columns={lotColumns}
              data={lotPagination.pageItems}
              loading={loadingLots}
              emptyMessage={emptyMessage}
              onRowClick={(row) => setSelectedLotId(row.id)}
            />
          ) : (
            <VirtualGrid
              columns={movementColumns}
              data={movementPagination.pageItems}
              loading={loadingMovements}
              emptyMessage={emptyMessage}
            />
          ))}
      </ListPage>
      <Drawer.Root
        isOpen={showAdjustment}
        onOpenChange={(open) => {
          if (!open && !savingAdjustment) setShowAdjustment(false);
        }}
      >
        <Drawer.Backdrop
          isDismissable={!savingAdjustment}
          isKeyboardDismissDisabled={savingAdjustment}
          className="bg-black/60 backdrop-blur-sm"
        >
          <Drawer.Content placement="right">
            <Drawer.Dialog
              aria-label={t(
                adjusting ? 'inventory.stockView.adjustTitle' : 'inventory.stockView.registerStock',
              )}
              className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[520px]"
            >
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t(
                    adjusting
                      ? 'inventory.stockView.adjustTitle'
                      : 'inventory.stockView.registerStock',
                  )}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  isDisabled={savingAdjustment}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={18} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body
                style={{ marginLeft: 0, width: '100%' }}
                className="min-h-0 flex-1 overflow-y-auto px-6 py-4 text-sm text-text-secondary"
              >
                {showAdjustment && (
                  <StockAdjustmentForm
                    key={`${tenantId}|${adjusting?.id ?? 'new'}`}
                    balance={adjusting}
                    balances={balances}
                    products={productsQuery.data ?? []}
                    warehouses={warehouses ?? []}
                    onClose={() => setShowAdjustment(false)}
                    onSaved={() => {
                      setShowAdjustment(false);
                      toastService.success(
                        t('inventory.stockView.adjustSuccessTitle'),
                        t('inventory.stockView.adjustSuccessBody'),
                      );
                    }}
                  />
                )}
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
      <Drawer.Root
        isOpen={!!selectedLotId}
        onOpenChange={(open) => {
          if (!open) setSelectedLotId('');
        }}
      >
        <Drawer.Backdrop isDismissable className="bg-black/60 backdrop-blur-sm">
          <Drawer.Content placement="right">
            <Drawer.Dialog
              aria-label={t('inventory.stockView.lotDetails')}
              className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[520px]"
            >
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('inventory.stockView.lotDetails')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={18} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body
                style={{ marginLeft: 0, width: '100%' }}
                className="min-h-0 flex-1 overflow-y-auto px-6 py-4 text-sm text-text-secondary"
              >
                {loadingSelectedLot && <p>{t('common.loading')}</p>}
                {selectedLot && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs uppercase text-text-secondary">
                          {t('inventory.stockView.lotNumber')}
                        </div>
                        <div className="font-medium text-text-primary">
                          {selectedLot.lotNumber ?? '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs uppercase text-text-secondary">
                          {t('inventory.stockView.serialNumber')}
                        </div>
                        <div className="font-medium text-text-primary">
                          {selectedLot.serialNumber ?? '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs uppercase text-text-secondary">
                          {t('inventory.stockView.quantity')}
                        </div>
                        <div className="font-mono text-text-primary">
                          {formatNumber(selectedLot.quantity)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs uppercase text-text-secondary">
                          {t('inventory.stockView.expiration')}
                        </div>
                        <div className="text-text-primary">
                          {selectedLot.expirationDate
                            ? new Date(selectedLot.expirationDate).toLocaleDateString(locale)
                            : '—'}
                        </div>
                      </div>
                    </div>
                    <div>
                      <h3 className="mb-2 font-semibold text-text-primary">
                        {t('inventory.stockView.provenance')}
                      </h3>
                      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3">
                        <div>
                          {t('inventory.stockView.supplier')}: {selectedLot.supplierName ?? '—'}
                        </div>
                        <div>
                          {t('inventory.stockView.purchaseOrder')}:{' '}
                          {selectedLot.purchaseOrderNumber ?? '—'}
                        </div>
                        <div>
                          {t('inventory.stockView.unitCost')}:{' '}
                          {selectedLot.unitCost == null
                            ? '—'
                            : `${formatMoneyValue(selectedLot.unitCost)} ${selectedLot.currency ?? ''}`}
                        </div>
                        <div>
                          {t('inventory.stockView.receivedQuantity')}:{' '}
                          {selectedLot.receivedQuantity == null
                            ? '—'
                            : formatNumber(selectedLot.receivedQuantity)}
                        </div>
                        <div>
                          {t('inventory.stockView.conversion')}:{' '}
                          {selectedLot.conversionFactor ?? '—'}
                        </div>
                      </div>
                    </div>
                    <div>
                      <h3 className="mb-2 font-semibold text-text-primary">
                        {t('inventory.stockView.lotMovements')}
                      </h3>
                      {(selectedLot.movements ?? []).length === 0 ? (
                        <p>—</p>
                      ) : (
                        <ul className="space-y-2">
                          {selectedLot.movements?.map((movement) => (
                            <li
                              key={movement.id}
                              className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                            >
                              <span>{new Date(movement.createdAt).toLocaleString(locale)}</span>
                              <span className="font-mono">{formatNumber(movement.quantity)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}
