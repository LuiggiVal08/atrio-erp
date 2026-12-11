import { useForm, useStore } from '@tanstack/react-form';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Drawer } from '@/core/components/Drawer';
import type { InventoryProduct } from '@/modules/inventory/store/inventory-store';
import { useAddPriceListItem } from '@/modules/purchases/hooks/usePriceLists';
import { useSupplierProductPrices } from '@/modules/purchases/hooks/useSupplierProductPrices';
import {
  applyServerErrors,
  FormCombobox,
  FormInput,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import {
  priceListItemFormSchema,
  type PriceListItemFormValues,
} from '@/shared/validation/price-list';

const defaultValues: PriceListItemFormValues = {
  productId: '',
  unitPrice: 0,
  purchaseUnit: '',
  conversionFactor: 1,
  minQuantity: 0,
};

interface PriceListItemFormDrawerProps {
  open: boolean;
  onClose: () => void;
  priceListId: string;
  currency: string;
  vendorId: string;
  products: InventoryProduct[];
  linkedProductIds: string[];
  onSearch: (query: string) => void;
  searching: boolean;
}

function valuesForProduct(
  product: InventoryProduct | undefined,
  unitPrice: number,
): PriceListItemFormValues {
  if (!product) return defaultValues;
  return {
    productId: product.id,
    unitPrice,
    purchaseUnit: product.purchaseUnit || product.baseUnit || '',
    conversionFactor: Number(product.conversionFactor) > 0 ? Number(product.conversionFactor) : 1,
    minQuantity: 0,
  };
}

export function PriceListItemFormDrawer({
  open,
  onClose,
  priceListId,
  currency,
  vendorId,
  products,
  linkedProductIds,
  onSearch,
  searching,
}: PriceListItemFormDrawerProps) {
  const { t } = useTranslation();
  const addItem = useAddPriceListItem();
  const [serverError, setServerError] = useState('');
  const [priceTouched, setPriceTouched] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState('');
  const appliedSuggestionFor = useRef<string | null>(null);

  const form = useForm({
    defaultValues,
    validators: { onSubmit: priceListItemFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await addItem.mutateAsync({
          priceListId,
          productId: value.productId,
          unitPrice: value.unitPrice,
          purchaseUnit: value.purchaseUnit,
          conversionFactor: value.conversionFactor,
          minQuantity: value.minQuantity ?? 0,
        });
        close();
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const values = useStore(form.store, (state) => state.values);

  const close = () => {
    form.reset(defaultValues);
    appliedSuggestionFor.current = null;
    setSelectedProductId('');
    setPriceTouched(false);
    setServerError('');
    onSearch('');
    onClose();
  };

  const { data: history } = useSupplierProductPrices(selectedProductId || undefined);
  const linkedIds = useMemo(() => new Set(linkedProductIds), [linkedProductIds]);
  const selectedProduct = products.find((product) => product.id === selectedProductId);

  const historyCost = useMemo(() => {
    const now = new Date();
    const lastCost = (history ?? [])
      .filter(
        (record) =>
          record.productId === selectedProductId &&
          record.supplierId === vendorId &&
          record.isActive &&
          normalizeCurrency(record.currency) === currency &&
          new Date(record.validFrom).getTime() <= now.getTime() &&
          (!record.validTo || new Date(record.validTo).getTime() >= now.getTime()),
      )
      .sort(
        (a, b) => new Date(b.validFrom).getTime() - new Date(a.validFrom).getTime(),
      )[0]?.unitCost;
    if (lastCost == null) return null;
    const cost = Number(lastCost);
    return Number.isFinite(cost) ? cost : null;
  }, [history, selectedProductId, vendorId, currency]);

  const suggestedCost =
    historyCost ?? selectedProduct?.averageCost ?? selectedProduct?.supplierUnitCost ?? 0;

  useEffect(() => {
    if (!selectedProductId || priceTouched || historyCost == null || historyCost <= 0) return;
    if (appliedSuggestionFor.current === selectedProductId) return;
    appliedSuggestionFor.current = selectedProductId;
    form.setFieldValue('unitPrice', historyCost);
  }, [form, selectedProductId, historyCost, priceTouched]);

  const productOptions = products.map((product) => ({
    id: product.id,
    name: `${product.sku} · ${product.name}`,
    badge: linkedIds.has(product.id) ? t('purchasing.priceListLinkedToSupplier') : undefined,
  }));

  const handleProductChange = (productId: string) => {
    const product = products.find((candidate) => candidate.id === productId);
    const next = valuesForProduct(product, product?.averageCost ?? product?.supplierUnitCost ?? 0);
    appliedSuggestionFor.current = null;
    setSelectedProductId(productId);
    form.setFieldValue('productId', next.productId);
    form.setFieldValue('unitPrice', next.unitPrice);
    form.setFieldValue('purchaseUnit', next.purchaseUnit);
    form.setFieldValue('conversionFactor', next.conversionFactor);
    form.setFieldValue('minQuantity', next.minQuantity ?? 0);
    setPriceTouched(false);
    setServerError('');
  };

  const computedBaseCost =
    values.conversionFactor > 0 ? Number(values.unitPrice) / Number(values.conversionFactor) : 0;

  return (
    <Drawer open={open} onClose={close} title={t('purchasing.priceListAddItem')}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
        className="space-y-5"
      >
        <div className="space-y-4">
          <FormCombobox
            form={form}
            name="productId"
            label={t('purchasing.priceListProduct')}
            options={productOptions}
            placeholder={t('purchasing.priceListProductPlaceholder')}
            required
            onSearch={onSearch}
            loading={searching}
            onValueChange={handleProductChange}
          />
          <FormInput
            form={form}
            name="unitPrice"
            label={t('purchasing.unitPrice')}
            type="number"
            min={0}
            step={0.01}
            description={`${t('purchasing.priceListCurrency')}: ${currency}`}
            onValueChange={() => setPriceTouched(true)}
          />
          <FormInput
            form={form}
            name="purchaseUnit"
            label={t('purchasing.priceListPurchaseUnit')}
            type="text"
          />
          <FormInput
            form={form}
            name="conversionFactor"
            label={t('purchasing.priceListConversionFactor')}
            type="number"
            min={0.000001}
            step={0.01}
          />
          <FormInput
            form={form}
            name="minQuantity"
            label={t('purchasing.priceListMinQuantity')}
            type="number"
            min={0}
            step={0.01}
          />
          <div className="rounded-xl border border-border bg-canvas p-4 text-xs text-text-secondary">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-text-secondary">{t('purchasing.priceListSuggestedCost')}</p>
                <p className="mt-1 text-sm font-medium text-text-primary">
                  {suggestedCost > 0 ? formatMoney(suggestedCost, currency) : '—'}
                </p>
              </div>
              <div>
                <p className="text-text-secondary">{t('purchasing.priceListBaseUnitCost')}</p>
                <p className="mt-1 text-sm font-medium text-text-primary">
                  {computedBaseCost > 0 ? formatMoney(computedBaseCost, currency) : '—'}
                </p>
              </div>
              {selectedProduct?.supplierSku && (
                <div className="sm:col-span-2">
                  <p className="text-text-secondary">{t('purchasing.priceListSupplierSku')}</p>
                  <p className="mt-1 font-mono text-sm text-text-primary">
                    {selectedProduct.supplierSku}
                  </p>
                </div>
              )}
            </div>
            <p className="mt-3">{t('purchasing.priceListFormHint')}</p>
            {!priceTouched && suggestedCost > 0 && selectedProductId && (
              <button
                type="button"
                onClick={() => form.setFieldValue('unitPrice', suggestedCost)}
                className="mt-2 text-xs text-accent hover:underline"
              >
                {t('purchasing.priceListUseSuggested')}
              </button>
            )}
          </div>
        </div>
        {serverError && (
          <p role="alert" className="text-xs text-error">
            {serverError}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={close}
            className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={addItem.isPending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
          >
            {t('purchasing.priceListAddItem')}
          </button>
        </div>
      </form>
    </Drawer>
  );
}
