import { ArrowLeft, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import type { InventoryProduct } from '@/modules/inventory/store/inventory-store';
import { PriceListItemFormDrawer } from '@/modules/purchases/components/PriceListItemFormDrawer';
import {
  usePriceList,
  usePriceListItems,
  usePriceListRevisions,
  usePriceListCatalogProducts,
  useRemovePriceListItem,
  useUpdatePriceListItem,
  type PriceListItem,
} from '@/modules/purchases/hooks/usePriceLists';
import { useSupplierProductPrices } from '@/modules/purchases/hooks/useSupplierProductPrices';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';

interface PriceItemRowProps {
  item: PriceListItem;
  product?: InventoryProduct;
  currency: string;
  vendorId: string;
  priceListId: string;
}

function PriceItemRow({ item, product, currency, vendorId, priceListId }: PriceItemRowProps) {
  const { t } = useTranslation();
  const updateItem = useUpdatePriceListItem();
  const removeItem = useRemovePriceListItem();
  const { data: history } = useSupplierProductPrices(item.productId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    unitPrice: String(item.unitPrice),
    purchaseUnit: item.purchaseUnit ?? product?.purchaseUnit ?? product?.baseUnit ?? '',
    conversionFactor: String(item.conversionFactor ?? 1),
    minQuantity: item.minQuantity == null ? '' : String(item.minQuantity),
  });
  const [priceError, setPriceError] = useState('');

  const now = new Date();
  const lastCost = (history ?? [])
    .filter(
      (record) =>
        record.productId === item.productId &&
        record.supplierId === vendorId &&
        record.isActive &&
        normalizeCurrency(record.currency) === currency &&
        new Date(record.validFrom).getTime() <= now.getTime() &&
        (!record.validTo || new Date(record.validTo).getTime() >= now.getTime()),
    )
    .sort((a, b) => new Date(b.validFrom).getTime() - new Date(a.validFrom).getTime())[0]?.unitCost;

  const commit = async () => {
    const unitPrice = Number(draft.unitPrice);
    const conversionFactor = Number(draft.conversionFactor);
    const minQuantity = draft.minQuantity === '' ? 0 : Number(draft.minQuantity);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setPriceError(t('purchasing.priceListInvalidPrice'));
      return;
    }
    if (!Number.isFinite(conversionFactor) || conversionFactor <= 0) {
      setPriceError(t('purchasing.priceListInvalidConversion'));
      return;
    }
    if (!Number.isFinite(minQuantity) || minQuantity < 0) {
      setPriceError(t('purchasing.priceListInvalidMinQuantity'));
      return;
    }
    setPriceError('');
    try {
      await updateItem.mutateAsync({
        priceListId,
        itemId: item.id,
        unitPrice,
        purchaseUnit: draft.purchaseUnit,
        conversionFactor,
        minQuantity,
      });
      setEditing(false);
    } catch {
      setPriceError(t('common.saveUnconfirmed'));
    }
  };

  const updateDraft = (key: keyof typeof draft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setPriceError('');
  };

  return (
    <tr>
      <td className="px-3 py-2 text-sm text-text-primary">
        <div className="font-medium">{product?.name ?? item.productId}</div>
        <div className="font-mono text-xs text-text-secondary">
          {product?.sku ?? item.productId}
        </div>
        {(product?.supplierSku || item.purchaseUnit || product?.baseUnit) && (
          <div className="mt-0.5 text-xs text-text-secondary">
            {[
              product?.supplierSku
                ? `${t('purchasing.priceListSupplierSku')}: ${product.supplierSku}`
                : null,
              item.purchaseUnit ?? product?.purchaseUnit ?? product?.baseUnit,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        )}
      </td>
      <td className="px-3 py-2 text-right text-xs text-text-secondary">
        {lastCost != null
          ? formatMoney(Number(lastCost), currency)
          : product?.averageCost != null
            ? formatMoney(Number(product.averageCost), currency)
            : '—'}
      </td>
      <td className="px-3 py-2 text-right">
        {editing ? (
          <div className="flex flex-col items-end gap-1">
            <div className="grid w-56 grid-cols-2 gap-1">
              <label className="text-left text-xs text-text-secondary">
                {t('purchasing.unitPrice')}
                <input
                  aria-label={t('purchasing.unitPrice')}
                  type="number"
                  min={0}
                  step={0.01}
                  value={draft.unitPrice}
                  onChange={(event) => updateDraft('unitPrice', event.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary"
                />
              </label>
              <label className="text-left text-xs text-text-secondary">
                {t('purchasing.priceListPurchaseUnit')}
                <input
                  aria-label={t('purchasing.priceListPurchaseUnit')}
                  type="text"
                  value={draft.purchaseUnit}
                  onChange={(event) => updateDraft('purchaseUnit', event.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary"
                />
              </label>
              <label className="text-left text-xs text-text-secondary">
                {t('purchasing.priceListConversionFactor')}
                <input
                  aria-label={t('purchasing.priceListConversionFactor')}
                  type="number"
                  min={0.000001}
                  step={0.01}
                  value={draft.conversionFactor}
                  onChange={(event) => updateDraft('conversionFactor', event.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary"
                />
              </label>
              <label className="text-left text-xs text-text-secondary">
                {t('purchasing.priceListMinQuantity')}
                <input
                  aria-label={t('purchasing.priceListMinQuantity')}
                  type="number"
                  min={0}
                  step={0.01}
                  value={draft.minQuantity}
                  onChange={(event) => updateDraft('minQuantity', event.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={updateItem.isPending}
                onClick={() => void commit()}
                className="text-xs text-accent hover:underline disabled:opacity-50"
              >
                {t('common.save')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({
                    unitPrice: String(item.unitPrice),
                    purchaseUnit:
                      item.purchaseUnit ?? product?.purchaseUnit ?? product?.baseUnit ?? '',
                    conversionFactor: String(item.conversionFactor ?? 1),
                    minQuantity: item.minQuantity == null ? '' : String(item.minQuantity),
                  });
                  setPriceError('');
                  setEditing(false);
                }}
                className="text-xs text-text-secondary hover:underline"
              >
                {t('common.cancel')}
              </button>
            </div>
            {priceError && (
              <p role="alert" className="text-xs text-error">
                {priceError}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-end gap-0.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="tabular-nums text-text-primary hover:underline"
              title={t('purchasing.priceListEditPrice')}
            >
              {formatMoney(item.unitPrice, currency)}
            </button>
            <span className="text-xs text-text-secondary">
              {item.purchaseUnit} · <span>x{item.conversionFactor}</span>
            </span>
            {item.minQuantity != null && (
              <span className="text-xs text-text-secondary">
                {t('purchasing.priceListMinQuantityShort').replace(
                  '{value}',
                  String(item.minQuantity),
                )}
              </span>
            )}
            <span className="text-xs font-medium tabular-nums text-text-primary">
              {formatMoney(Number(item.baseUnitCost ?? 0), currency)}
            </span>
          </div>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        <button
          type="button"
          disabled={removeItem.isPending}
          onClick={() => removeItem.mutate({ priceListId, itemId: item.id })}
          className="text-xs text-error hover:underline disabled:opacity-50"
        >
          {t('purchasing.priceListRemoveItem')}
        </button>
      </td>
    </tr>
  );
}

export function PriceListDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, locale } = useTranslation();
  const { data: priceList, isLoading, refetch, isFetching } = usePriceList(id);
  const { data: items, isLoading: itemsLoading } = usePriceListItems(id);
  const revisionQuery = usePriceListRevisions(id);
  const [productSearch, setProductSearch] = useState('');
  const catalogQuery = usePriceListCatalogProducts(productSearch);
  const { data: vendorProducts } = useInventoryProducts(priceList?.vendorId);
  const { data: allProducts } = useInventoryProducts();
  const [showAddItem, setShowAddItem] = useState(false);

  if (isLoading) {
    return <SkeletonDetail />;
  }

  if (!priceList) {
    return <div className="p-6 text-sm text-error">{t('common.notFound')}</div>;
  }

  const currency = normalizeCurrency(priceList.currency);
  const productById = new Map((allProducts ?? []).map((product) => [product.id, product]));
  const linkedProductIds = (vendorProducts ?? []).map((product) => product.id);
  const revisions =
    revisionQuery.data ??
    (revisionQuery as unknown as { revisions?: typeof revisionQuery.data }).revisions ??
    [];

  return (
    <div className="h-full overflow-auto bg-canvas p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate('/purchasing/price-lists')}
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              {t('purchasing.backToPriceLists')}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-text-primary">{priceList.name}</h1>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  priceList.isActive
                    ? 'bg-success/10 text-success'
                    : 'bg-text-secondary/10 text-text-secondary'
                }`}
              >
                {priceList.isActive ? t('common.yes') : t('common.no')}
              </span>
            </div>
            <p className="mt-1 text-xs text-text-secondary">{t('purchasing.priceListDetail')}</p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label={t('common.refresh')}
            className="rounded-lg border border-border p-2 text-text-secondary hover:text-text-primary disabled:opacity-50"
          >
            <RotateCw size={15} aria-hidden="true" className={isFetching ? 'animate-spin' : ''} />
          </button>
        </div>

        <section className="grid gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.priceListVendor')}</p>
            <p className="mt-1 text-sm font-medium text-text-primary">
              {priceList.vendorName ?? priceList.vendorId}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.priceListCurrency')}</p>
            <p className="mt-1 text-sm font-medium text-text-primary">{currency}</p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.priceListValidFrom')}</p>
            <p className="mt-1 text-sm text-text-primary">
              {priceList.validFrom ? new Date(priceList.validFrom).toLocaleDateString(locale) : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.priceListValidTo')}</p>
            <p className="mt-1 text-sm text-text-primary">
              {priceList.validTo ? new Date(priceList.validTo).toLocaleDateString(locale) : '—'}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">
            {t('purchasing.priceListRevisions')}
          </h2>
          <div className="space-y-2">
            {revisions.length === 0 ? (
              <p className="text-xs text-text-secondary">{t('common.noResults')}</p>
            ) : (
              revisions.map((revision) => (
                <div
                  key={revision.revisionId ?? revision.revisionNumber}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs"
                >
                  <span className="font-medium text-text-primary">
                    {t('purchasing.priceListRevisionNumber').replace(
                      '{number}',
                      String(revision.revisionNumber),
                    )}
                  </span>
                  <span className="text-text-secondary">
                    {new Date(revision.createdAt).toLocaleDateString(locale)} · {revision.currency}{' '}
                    ·{' '}
                    <span>
                      {t('purchasing.priceListRevisionItems').replace(
                        '{count}',
                        String(revision.itemCount ?? 0),
                      )}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {t('purchasing.priceListItems')}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddItem(true)}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:opacity-90"
            >
              {t('purchasing.priceListAddItem')}
            </button>
          </div>
          {itemsLoading ? (
            <p className="text-xs text-text-secondary">{t('common.loading')}</p>
          ) : !items?.length ? (
            <p className="rounded-lg border border-border bg-canvas px-3 py-4 text-center text-xs text-text-secondary">
              {t('purchasing.priceListNoItems')}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-canvas text-xs text-text-secondary">
                  <tr>
                    <th className="px-3 py-2 text-left">{t('purchasing.priceListProduct')}</th>
                    <th className="w-36 px-3 py-2 text-right">
                      {t('purchasing.priceListLastCost')}
                    </th>
                    <th className="w-64 px-3 py-2 text-right">{t('purchasing.unitPrice')}</th>
                    <th className="w-24 px-3 py-2">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((item) => (
                    <PriceItemRow
                      key={item.id}
                      item={item}
                      product={productById.get(item.productId)}
                      currency={currency}
                      vendorId={priceList.vendorId}
                      priceListId={priceList.id}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-text-secondary">{t('purchasing.priceListHistoryHint')}</p>
        </section>

        <PriceListItemFormDrawer
          open={showAddItem}
          onClose={() => {
            setShowAddItem(false);
            setProductSearch('');
          }}
          priceListId={priceList.id}
          currency={currency}
          vendorId={priceList.vendorId}
          products={catalogQuery.products}
          linkedProductIds={linkedProductIds}
          onSearch={setProductSearch}
          searching={catalogQuery.isFetching}
        />
      </div>
    </div>
  );
}

function SkeletonDetail() {
  const { t } = useTranslation();
  return <div className="p-6 text-sm text-text-secondary">{t('common.loading')}</div>;
}
