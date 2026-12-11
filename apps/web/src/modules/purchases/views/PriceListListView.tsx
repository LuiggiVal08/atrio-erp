import { useForm } from '@tanstack/react-form';
import { RotateCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Drawer } from '@/core/components/Drawer';
import { ListPagination } from '@/core/components/ListPagination';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import {
  usePriceLists,
  useCreatePriceList,
  type PriceList,
} from '@/modules/purchases/hooks/usePriceLists';
import {
  applyServerErrors,
  resolveServerErrorMessage,
  clearServerErrors,
  FormCheckbox,
  FormInput,
  FormSelect,
} from '@/shared/form';
import { usePagination } from '@/shared/hooks/usePagination';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useVendors } from '@/shared/hooks/useVendors';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { priceListFormSchema, type PriceListFormValues } from '@/shared/validation/price-list';

const defaultValuesFor = (referenceCurrency: string): PriceListFormValues => ({
  name: '',
  vendorId: '',
  currency: referenceCurrency,
  validFrom: '',
  validTo: '',
  isActive: true,
});

export function PriceListListView() {
  const { t, locale } = useTranslation();
  const referenceCurrency = useReferenceCurrency();
  const navigate = useNavigate();
  const [vendorFilter, setVendorFilter] = useState('');
  const {
    data: priceLists,
    isLoading,
    refetch,
    isFetching,
  } = usePriceLists({
    vendorId: vendorFilter || undefined,
  });
  const { data: vendors } = useVendors();
  const createMutation = useCreatePriceList();
  const [showForm, setShowForm] = useState(false);
  const [serverError, setServerError] = useState('');
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const vendorNameById = useMemo(
    () => new Map((vendors ?? []).map((vendor) => [vendor.id, vendor.legalName])),
    [vendors],
  );

  const form = useForm({
    defaultValues: defaultValuesFor(referenceCurrency),
    validators: { onSubmit: priceListFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await createMutation.mutateAsync({
          name: value.name.trim(),
          vendorId: value.vendorId,
          currency: value.currency,
          validFrom: value.validFrom || undefined,
          validTo: value.validTo || undefined,
          isActive: value.isActive,
        });
        form.reset(defaultValuesFor(referenceCurrency));
        setShowForm(false);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const toggleForm = () => {
    clearServerErrors(form);
    setServerError('');
    setShowForm((visible) => !visible);
  };

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return priceLists ?? [];
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...(priceLists ?? [])].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [priceLists ?? [], sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<PriceList>[] = [
    { key: 'name', label: t('purchasing.priceListName'), sortable: true },
    {
      key: 'vendorName',
      label: t('purchasing.priceListVendor'),
      render: (_, row) =>
        row.vendorName ?? vendorNameById.get(row.vendorId) ?? t('purchasing.priceListNoVendor'),
    },
    {
      key: 'currency',
      label: t('purchasing.priceListCurrency'),
      width: 80,
      render: (v) => normalizeCurrency(String(v)),
    },
    {
      key: 'revisionNumber',
      label: t('purchasing.priceListRevisionPreview'),
      width: 150,
      render: (_, row) =>
        t('purchasing.priceListRevisionPreviewCell')
          .replace('{revision}', String(row.revisionNumber ?? 1))
          .replace('{count}', String(row.itemCount ?? row.items?.length ?? 0)),
    },
    {
      key: 'validFrom',
      label: t('purchasing.priceListValidFrom'),
      width: 110,
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : '—'),
    },
    {
      key: 'validTo',
      label: t('purchasing.priceListValidTo'),
      width: 110,
      render: (v) => (v ? new Date(v as string).toLocaleDateString() : '—'),
    },
    {
      key: 'isActive',
      label: t('purchasing.priceListActive'),
      width: 70,
      render: (v) => (v ? t('common.yes') : t('common.no')),
    },
    {
      key: 'createdAt',
      label: t('reports.history.date'),
      width: 130,
      render: (v) => new Date(v as string).toLocaleDateString(),
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('purchasing.priceLists')}</h1>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            {t('purchasing.priceListVendor')}
            <select
              aria-label={t('purchasing.priceListVendor')}
              value={vendorFilter}
              onChange={(event) => setVendorFilter(event.target.value)}
              className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-primary"
            >
              <option value="">{t('purchasing.priceListAllVendors')}</option>
              {(vendors ?? []).map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.legalName}
                </option>
              ))}
            </select>
          </label>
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
            onClick={toggleForm}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90"
          >
            {t('purchasing.createPriceList')}
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <Drawer open={showForm} onClose={toggleForm} title={t('purchasing.createPriceList')}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
            className="space-y-5"
          >
            <div className="space-y-4">
              <FormInput form={form} name="name" label={t('purchasing.priceListName')} required />
              <FormSelect
                form={form}
                name="vendorId"
                label={t('purchasing.priceListVendor')}
                required
                options={[
                  { value: '', label: t('purchasing.priceListVendorPlaceholder') },
                  ...(vendors ?? []).map((vendor) => ({
                    value: vendor.id,
                    label: vendor.legalName,
                  })),
                ]}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormSelect
                  form={form}
                  name="currency"
                  label={t('purchasing.priceListCurrency')}
                  options={currencyOptions}
                />
                <FormInput
                  form={form}
                  name="validFrom"
                  type="date"
                  label={t('purchasing.priceListValidFrom')}
                />
                <FormInput
                  form={form}
                  name="validTo"
                  type="date"
                  label={t('purchasing.priceListValidTo')}
                />
              </div>
              <FormCheckbox form={form} name="isActive" label={t('purchasing.priceListActive')} />
            </div>
            {serverError && (
              <p role="alert" className="text-xs text-error">
                {serverError}
              </p>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={toggleForm}
                className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
              >
                {t('common.create')}
              </button>
            </div>
          </form>
        </Drawer>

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
          emptyMessage={t('purchasing.priceListEmpty')}
          onRowClick={(row) => navigate(`/purchasing/price-lists/${row.id}`)}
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
