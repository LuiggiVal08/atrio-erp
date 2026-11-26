import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from '@tanstack/react-form';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import {
  useAddPriceListItem,
  usePriceList,
  usePriceListItems,
  useRemovePriceListItem,
} from '@/modules/purchases/hooks/usePriceLists';
import { useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { applyServerErrors, FormInput, FormSelect, resolveServerErrorMessage } from '@/shared/form';
import {
  priceListItemFormSchema,
  type PriceListItemFormValues,
} from '@/shared/validation/price-list';

const defaultValues: PriceListItemFormValues = { productId: '', unitPrice: 0 };

export function PriceListDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, locale } = useTranslation();
  const { data: priceList, isLoading, refetch, isFetching } = usePriceList(id);
  const { data: items, isLoading: itemsLoading } = usePriceListItems(id);
  const { data: products } = useInventoryProducts();
  const addItem = useAddPriceListItem();
  const removeItem = useRemovePriceListItem();
  const [serverError, setServerError] = useState('');

  const form = useForm({
    defaultValues,
    validators: { onSubmit: priceListItemFormSchema },
    onSubmit: async ({ value }) => {
      if (!id) return;
      setServerError('');
      try {
        await addItem.mutateAsync({
          priceListId: id,
          productId: value.productId,
          unitPrice: value.unitPrice,
        });
        form.reset(defaultValues);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const money = (value: number, currency: string) => formatMoney(value, currency);

  if (isLoading) {
    return <div className="p-6 text-sm text-text-secondary">{t('common.loading')}</div>;
  }

  if (!priceList) {
    return <div className="p-6 text-sm text-error">{t('common.notFound')}</div>;
  }

  const currency = normalizeCurrency(priceList.currency);
  const productOptions = (products ?? []).map((product) => ({
    value: product.id,
    label: `${product.sku} · ${product.name}`,
  }));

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
            <h1 className="text-xl font-bold text-text-primary">{priceList.name}</h1>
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
            <p className="text-xs text-text-secondary">{t('purchasing.priceListType')}</p>
            <p className="mt-1 text-sm font-medium text-text-primary">
              {t(`purchasing.priceListTypes.${priceList.type || 'purchase'}`)}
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
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-text-secondary">
            {t('purchasing.priceListItems')}
          </h2>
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
                    <th className="px-3 py-2 text-left">{t('purchasing.productId')}</th>
                    <th className="px-3 py-2 text-right">{t('purchasing.unitPrice')}</th>
                    <th className="w-24 px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-mono text-xs text-text-primary">{item.productId}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-text-primary">
                        {money(item.unitPrice, currency)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={removeItem.isPending}
                          onClick={() => removeItem.mutate({ priceListId: id!, itemId: item.id })}
                          className="text-xs text-error hover:underline disabled:opacity-50"
                        >
                          {t('purchasing.priceListRemoveItem')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-text-secondary">
            {t('purchasing.priceListAddItem')}
          </h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="min-w-64 flex-1">
              <FormSelect
                form={form}
                name="productId"
                label={t('purchasing.productId')}
                options={productOptions}
                required
              />
            </div>
            <div className="w-40">
              <FormInput
                form={form}
                name="unitPrice"
                label={t('purchasing.unitPrice')}
                type="number"
                min={0}
                step={0.01}
              />
            </div>
            <button
              type="submit"
              disabled={addItem.isPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {t('purchasing.priceListAddItem')}
            </button>
          </form>
          {serverError && (
            <p role="alert" className="mt-3 text-xs text-error">{serverError}</p>
          )}
        </section>
      </div>
    </div>
  );
}
