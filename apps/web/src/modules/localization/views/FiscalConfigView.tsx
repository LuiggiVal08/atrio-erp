import { useForm } from '@tanstack/react-form';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';

import { Drawer } from '@/core/components/Drawer';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import {
  applyServerErrors,
  clearServerErrors,
  FormCheckbox,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { taxFormSchema, type TaxFormValues } from '@/shared/validation/tax';

import {
  TAX_TYPES,
  useTaxes,
  useCreateTax,
  useUpdateTax,
  type Tax,
  type TaxType,
} from '../hooks/useTaxes';

const TAX_TYPE_OPTIONS: Array<{ value: TaxType; label: string }> = [
  { value: 'VAT', label: 'IVA' },
  { value: 'TRANSACTION_TAX', label: 'IGTF / transacción' },
  { value: 'CONSUMPTION_TAX', label: 'Consumo' },
  { value: 'RETENTION', label: 'Retención' },
  { value: 'OTHER', label: 'Otro' },
];

const TAX_TYPE_LABELS = Object.fromEntries(
  TAX_TYPE_OPTIONS.map((option) => [option.value, option.label]),
) as Record<string, string>;

const DEFAULT_TAX_VALUES: TaxFormValues = {
  name: '',
  rate: '',
  type: 'VAT',
  country: 'VE',
  code: '',
  localCode: '',
  isActive: true,
};

function normalizeTaxType(type: string): TaxType {
  return (TAX_TYPES as readonly string[]).includes(type) ? (type as TaxType) : 'VAT';
}

export function FiscalConfigView() {
  const { t } = useTranslation();
  const { data: taxes = [], isLoading, isError, error, refetch, isFetching } = useTaxes();
  const createTax = useCreateTax();
  const updateTax = useUpdateTax();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<Tax | null>(null);
  const [formError, setFormError] = useState('');

  const form = useForm({
    defaultValues: DEFAULT_TAX_VALUES,
    validators: { onSubmit: taxFormSchema },
    onSubmit: async ({ value }) => {
      setFormError('');
      const rate = Number(value.rate);
      const name = value.name.trim();
      const country = value.country.trim().toUpperCase();
      try {
        if (editingTax) {
          await updateTax.mutateAsync({
            id: editingTax.id,
            name,
            rate,
            type: value.type,
            country,
            code: value.code?.trim() || null,
            localCode: value.localCode?.trim() || null,
            isActive: value.isActive ?? true,
          });
        } else {
          await createTax.mutateAsync({
            name,
            rate,
            type: value.type,
            country,
            code: value.code?.trim() || undefined,
            localCode: value.localCode?.trim() || undefined,
          });
        }
        clearServerErrors(form);
        closeDrawer();
      } catch (error) {
        const result = applyServerErrors(form, error);
        setFormError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const closeDrawer = () => {
    setDrawerOpen(false);
    setEditingTax(null);
    setFormError('');
    clearServerErrors(form);
    form.reset(DEFAULT_TAX_VALUES, { keepDefaultValues: true });
  };

  const openCreate = () => {
    setEditingTax(null);
    setFormError('');
    clearServerErrors(form);
    form.reset(DEFAULT_TAX_VALUES, { keepDefaultValues: true });
    setDrawerOpen(true);
  };

  const startEdit = (tax: Tax) => {
    setEditingTax(tax);
    setFormError('');
    clearServerErrors(form);
    form.reset(
      {
        name: tax.name,
        rate: String(tax.rate),
        type: normalizeTaxType(tax.type),
        country: tax.country || 'VE',
        code: tax.code ?? '',
        localCode: tax.localCode ?? '',
        isActive: tax.isActive ?? true,
      },
      { keepDefaultValues: true },
    );
    setDrawerOpen(true);
  };

  const isSaving = createTax.isPending || updateTax.isPending;

  const columns: GridColumn<Tax>[] = [
    { key: 'name', label: t('localization.tax.name'), sortable: true },
    {
      key: 'rate',
      label: t('localization.tax.rate'),
      width: 120,
      align: 'right',
      render: (v) => `${Number(v).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%`,
    },
    {
      key: 'code',
      label: 'Código',
      width: 140,
      render: (v, row) => <span className="tabular-nums">{String(v ?? row.localCode ?? '—')}</span>,
    },
    {
      key: 'type',
      label: 'Tipo',
      width: 160,
      render: (v) => TAX_TYPE_LABELS[String(v)] ?? String(v ?? '—'),
    },
    { key: 'country', label: t('localization.tax.country'), width: 90 },
    {
      key: 'isActive',
      label: 'Activo',
      width: 80,
      render: (v) => (v ? '✓' : '—'),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      width: 100,
      align: 'right',
      render: (_v, row) => (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            startEdit(row);
          }}
          aria-label={`${t('common.edit')} ${row.name}`}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        >
          <Pencil size={13} aria-hidden="true" />
          <span>{t('common.edit')}</span>
        </button>
      ),
    },
  ];

  if (isLoading) {
    return <ModuleSkeleton moduleName={t('localization.title')} />;
  }
  if (isError && taxes.length === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert error={error} onRetry={() => void refetch()} retrying={isFetching} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('localization.title')}</h1>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent hover:bg-accent/90"
        >
          <Plus size={15} aria-hidden="true" />
          {t('localization.tax.create')}
        </button>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="rounded-xl border border-border bg-surface p-4">
          <VirtualGrid
            columns={columns}
            data={taxes}
            loading={isLoading}
            emptyMessage={t('common.noResults')}
          />
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={t(editingTax ? 'localization.tax.edit' : 'localization.tax.create')}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="space-y-4"
        >
          <FormInput
            form={form}
            name="name"
            label={t('localization.tax.name')}
            placeholder={t('localization.tax.name')}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <FormInput
              form={form}
              name="rate"
              label={t('localization.tax.rate')}
              placeholder="16"
              inputMode="decimal"
              required
            />
            <FormSelect form={form} name="type" label="Tipo" options={TAX_TYPE_OPTIONS} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormInput
              form={form}
              name="country"
              label={t('localization.tax.country')}
              placeholder="VE"
              maxLength={2}
              required
            />
            <FormInput form={form} name="code" label="Código" placeholder="VE_IVA_16" />
          </div>
          <FormInput form={form} name="localCode" label="Código local" placeholder="G" />
          {editingTax && <FormCheckbox form={form} name="isActive" label="Activo" />}
          {formError && (
            <p role="alert" className="text-xs text-error">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={closeDrawer}
              disabled={isSaving}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent/90 disabled:opacity-50"
            >
              {t(editingTax ? 'common.save' : 'common.create')}
            </button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
