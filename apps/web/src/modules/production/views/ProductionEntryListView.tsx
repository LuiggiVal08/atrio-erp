import { Drawer } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';

import { ListPage } from '@/core/components/ListPage';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { toastService } from '@/core/services/toast-service';
import { useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { useWarehouses } from '@/modules/inventory/hooks/useWarehouses';
import { applyServerErrors, FormInput, FormSelect, resolveServerErrorMessage } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  productionEntryDefaults,
  productionEntryFormSchema,
} from '@/shared/validation/production-entry';

import {
  useCancelProductionEntry,
  useCreateProductionEntry,
  usePostProductionEntry,
  useProductionEntries,
} from '../hooks/useProductionEntries';

export function ProductionEntryListView() {
  const { t } = useTranslation();
  const { data: entries = [], isLoading, isError, error, refetch } = useProductionEntries();
  const createEntry = useCreateProductionEntry();
  const postEntry = usePostProductionEntry();
  const cancelEntry = useCancelProductionEntry();
  const { data: warehouses = [] } = useWarehouses();
  const { data: products = [] } = useInventoryProducts();
  const [showForm, setShowForm] = useState(false);

  const form = useForm({
    defaultValues: { ...productionEntryDefaults },
    validators: { onSubmit: productionEntryFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await createEntry.mutateAsync({
          warehouseId: value.warehouseId,
          kind: value.kind,
          operationKey: value.operationKey || undefined,
          notes: value.notes || undefined,
          lines: value.lines.map((line) => ({
            productId: line.productId,
            quantity: Number(line.quantity),
            unitCost: Number(line.unitCost ?? 0),
          })),
        });
        toastService.success(t('production.created'));
        form.reset();
        setShowForm(false);
      } catch (err) {
        const message = resolveServerErrorMessage(
          applyServerErrors(form, err),
          t('production.createError'),
        );
        toastService.error(message);
      }
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const expectedBehavior = values.kind === 'CONSUMPTION' ? 'INPUT' : 'ELABORATED';
  const productOptions = products
    .filter(
      (product) =>
        (product.inventoryBehavior ?? (product.isService ? 'SERVICE' : 'RESALE')) ===
        expectedBehavior,
    )
    .map((product) => ({ value: product.id, label: `${product.sku} · ${product.name}` }));

  return (
    <>
      <ListPage title={t('production.title')} subtitle={t('production.subtitle')}>
        <div className="mb-4 flex justify-end">
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
          >
            <Plus size={14} aria-hidden="true" />
            {t('production.new')}
          </button>
        </div>
        {isError && (
          <ReadErrorAlert error={error} onRetry={() => void refetch()} retrying={isLoading} />
        )}
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0"
            >
              <div>
                <p className="text-sm font-semibold text-text-primary">
                  {t(`production.kind.${entry.kind}`)} · {entry.lines.length}{' '}
                  {t('production.lines')}
                </p>
                <p className="text-xs text-text-secondary">
                  {new Date(entry.createdAt).toLocaleString()} · {entry.operationKey ?? '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-surface-hover px-2 py-1 text-xs text-text-secondary">
                  {t(`production.status.${entry.status}`)}
                </span>
                {entry.status === 'DRAFT' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void postEntry.mutateAsync(entry.id)}
                      disabled={postEntry.isPending}
                      className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50"
                    >
                      {t('production.post')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void cancelEntry.mutateAsync(entry.id)}
                      disabled={cancelEntry.isPending}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary"
                    >
                      {t('common.cancel')}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
          {!isLoading && entries.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-text-secondary">
              {t('production.empty')}
            </p>
          )}
        </div>
      </ListPage>

      <Drawer.Root isOpen={showForm} onOpenChange={setShowForm}>
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[480px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('production.new')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <form
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    void form.handleSubmit();
                  }}
                  className="space-y-4"
                >
                  <FormSelect
                    form={form}
                    name="kind"
                    label={t('production.kindLabel')}
                    id="production-kind"
                    options={[
                      { value: 'CONSUMPTION', label: t('production.kind.CONSUMPTION') },
                      { value: 'OUTPUT', label: t('production.kind.OUTPUT') },
                    ]}
                  />
                  <FormSelect
                    form={form}
                    name="warehouseId"
                    label={t('inventory.warehouse')}
                    id="production-warehouse"
                    options={warehouses.map((warehouse) => ({
                      value: warehouse.id,
                      label: warehouse.name,
                    }))}
                  />
                  <FormInput
                    form={form}
                    name="operationKey"
                    label={t('production.operationKey')}
                    id="production-operation-key"
                  />
                  <FormInput
                    form={form}
                    name="notes"
                    label={t('common.notes')}
                    id="production-notes"
                  />
                  <FormSelect
                    form={form}
                    name="lines[0].productId"
                    label={t('production.product')}
                    id="production-product"
                    options={productOptions}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormInput
                      form={form}
                      name="lines[0].quantity"
                      label={t('inventory.quantity')}
                      id="production-quantity"
                      type="number"
                      min={0}
                      step={0.01}
                    />
                    <FormInput
                      form={form}
                      name="lines[0].unitCost"
                      label={t('inventory.product.purchaseCost')}
                      id="production-unit-cost"
                      type="number"
                      min={0}
                      step={0.01}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={createEntry.isPending}
                    className="w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-50"
                  >
                    {t('common.save')}
                  </button>
                </form>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}
