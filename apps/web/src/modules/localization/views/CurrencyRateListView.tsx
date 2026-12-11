import { useForm, useStore } from '@tanstack/react-form';
import { RotateCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Drawer } from '@/core/components/Drawer';
import { ListPagination } from '@/core/components/ListPagination';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { useTenantStore } from '@/core/tenant/store';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import { applyServerErrors, FormInput, FormSelect, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getActiveCurrencyOptions, getCurrencyLabel } from '@/shared/lib/currency';
import {
  currencyRateFormSchema,
  type CurrencyRateFormValues,
} from '@/shared/validation/currency-rate';

import { useTenantCurrencies } from '../hooks/useCurrencyConfig';
import {
  useCurrencyRates,
  useCreateCurrencyRate,
  usePreviewCurrencyRate,
  useSyncCurrencyRate,
  type CurrencyRate,
  type CurrencyRatePreview,
} from '../hooks/useCurrencyRates';
import { CurrencyRateHistoryChart } from './CurrencyRateHistoryChart';
import { RateSettingsCard } from './RateSettingsCard';

function providerIdsForChain(chain: string): string[] | undefined {
  if (chain === 'open-er-api') return ['open-er-api', 'frankfurter'];
  if (chain === 'frankfurter') return ['frankfurter', 'open-er-api'];
  return undefined;
}

function extractRateAttempts(error: unknown): string[] {
  const data = (error as { response?: { data?: { attempts?: unknown } } })?.response?.data;
  if (!Array.isArray(data?.attempts)) return [];
  return data.attempts.filter((attempt): attempt is string => typeof attempt === 'string');
}

export function CurrencyRateListView() {
  const { t, locale } = useTranslation();
  const fallbackBaseCurrency = useBaseCurrency();
  const translate = (key: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
      t(key),
    );
  const formatRate = (value: number) =>
    new Intl.NumberFormat(locale || 'es', { maximumFractionDigits: 6 }).format(value);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale || 'es', { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(value),
    );

  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const currencyOptions = useMemo(
    () => getActiveCurrencyOptions(tenantCurrencies, locale || 'es'),
    [tenantCurrencies, locale],
  );
  const { data: rates = [], isLoading, isError, error, refetch, isFetching } = useCurrencyRates();
  const createRate = useCreateCurrencyRate();
  const previewRate = usePreviewCurrencyRate();
  const syncRate = useSyncCurrencyRate();

  const [providerChain, setProviderChain] = useState('automatic');
  const [rateDrawerOpen, setRateDrawerOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [preview, setPreview] = useState<CurrencyRatePreview | null>(null);
  const initializedForRef = useRef<string | null>(null);

  const settings = tenant?.settings;
  const settingString = (key: string) =>
    typeof settings?.[key] === 'string' ? String(settings[key]) : '';
  const configuredForeignCurrency = settingString('foreignCurrency');
  const configuredProvider = settingString('exchangeRateProviders');
  const baseCurrency =
    tenantCurrencies.find((currency) => currency.isBase)?.currency ?? fallbackBaseCurrency;
  const referenceCurrencies = useMemo(
    () =>
      currencyOptions.map((option) => option.value).filter((currency) => currency !== baseCurrency),
    [baseCurrency, currencyOptions],
  );

  const defaultValues: CurrencyRateFormValues = {
    fromCurrency: 'USD',
    toCurrency: baseCurrency,
    rate: undefined,
    date: new Date().toISOString().slice(0, 10),
  };

  const form = useForm({
    defaultValues,
    validators: { onSubmit: currencyRateFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await createRate.mutateAsync({
          fromCurrency: value.fromCurrency,
          toCurrency: value.toCurrency,
          rate: value.rate as number,
          date: value.date,
        });
        form.setFieldValue('rate', undefined);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(
          resolveServerErrorMessage(
            result,
            'No se pudo registrar la tasa. Verifica los datos y vuelve a intentar.',
          ),
        );
      }
    },
  });

  useEffect(() => {
    if (!tenantId || !tenant || tenantCurrencies.length === 0) return;
    if (initializedForRef.current === tenantId) return;
    initializedForRef.current = tenantId;

    const from = currencyOptions.some((option) => option.value === configuredForeignCurrency)
      ? configuredForeignCurrency
      : (currencyOptions.find((option) => option.value !== baseCurrency)?.value ?? baseCurrency);
    const to = currencyOptions.some((option) => option.value === baseCurrency)
      ? baseCurrency
      : (currencyOptions[0]?.value ?? baseCurrency);
    form.reset(
      {
        fromCurrency: from,
        toCurrency: to,
        rate: undefined,
        date: new Date().toISOString().slice(0, 10),
      },
      { keepDefaultValues: true },
    );
    const allowedProviders = ['automatic', 'open-er-api', 'frankfurter', 'manual'];
    setProviderChain(
      allowedProviders.includes(configuredProvider) ? configuredProvider : 'automatic',
    );
  }, [
    tenantId,
    tenant,
    tenantCurrencies,
    currencyOptions,
    configuredForeignCurrency,
    configuredProvider,
    baseCurrency,
    form,
  ]);

  const fromCurrency = useStore(form.store, (state) => state.values.fromCurrency);
  const toCurrency = useStore(form.store, (state) => state.values.toCurrency);
  const rate = useStore(form.store, (state) => state.values.rate);
  const date = useStore(form.store, (state) => state.values.date);

  useEffect(() => {
    setPreview(null);
  }, [fromCurrency, toCurrency, providerChain]);

  useEffect(() => {
    if (syncRate.isSuccess) setPreview(null);
  }, [syncRate.isSuccess]);

  const latestRate = useMemo(
    () =>
      rates
        .filter((item) => item.fromCurrency === fromCurrency && item.toCurrency === toCurrency)
        .reduce<CurrencyRate | undefined>(
          (latest, item) =>
            !latest || Date.parse(item.date) > Date.parse(latest.date) ? item : latest,
          undefined,
        ),
    [rates, fromCurrency, toCurrency],
  );

  const handlePreview = async () => {
    if (fromCurrency === toCurrency || providerChain === 'manual') return;
    setServerError('');
    try {
      const result = await previewRate.mutateAsync({
        fromCurrency,
        toCurrency,
        providerIds: providerIdsForChain(providerChain),
      });
      setPreview(result);
    } catch (error) {
      const result = applyServerErrors(form, error);
      const message = resolveServerErrorMessage(
        result,
        'No se pudo consultar a los proveedores. Intenta de nuevo.',
      );
      const attempts = extractRateAttempts(error);
      setServerError(attempts.length ? `${message} · ${attempts.join(' | ')}` : message);
    }
  };

  const handleSyncConfirm = () => {
    if (!preview) return;
    syncRate.mutate({
      fromCurrency: preview.fromCurrency,
      toCurrency: preview.toCurrency,
      providerIds: providerIdsForChain(providerChain),
    });
  };

  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const rateCurrencyOptions = useMemo(() => {
    const currencies = new Set(currencyOptions.map((option) => option.value));
    for (const rate of rates) {
      currencies.add(rate.fromCurrency);
      currencies.add(rate.toCurrency);
    }
    return [...currencies].map((currency) => ({
      value: currency,
      label: getCurrencyLabel(currency, locale || 'es'),
    }));
  }, [currencyOptions, locale, rates]);
  const filteredRows = useMemo(
    () =>
      currencyFilter === 'all'
        ? rates
        : rates.filter(
            (rate) => rate.fromCurrency === currencyFilter || rate.toCurrency === currencyFilter,
          ),
    [currencyFilter, rates],
  );
  const sortedRows = useMemo(() => {
    if (!sortColumn) return filteredRows;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filteredRows].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [filteredRows, sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, {
    resetKey: `${currencyFilter}|${sortColumn}|${sortDirection}`,
  });

  const columns: GridColumn<CurrencyRate>[] = [
    {
      key: 'fromCurrency',
      label: t('localization.currencyRate.from'),
      width: 220,
      render: (value) => getCurrencyLabel(String(value), locale || 'es'),
    },
    {
      key: 'toCurrency',
      label: t('localization.currencyRate.to'),
      width: 220,
      render: (value) => getCurrencyLabel(String(value), locale || 'es'),
    },
    { key: 'rate', label: t('localization.currencyRate.rate'), width: 140, align: 'right' },
    {
      key: 'date',
      label: t('localization.currencyRate.date'),
      width: 160,
      sortable: true,
      render: (value) => formatDate(String(value)),
    },
    {
      key: 'provider',
      label: t('localization.currencyRate.provider'),
      width: 180,
      render: (_value, item) => item.provider ?? t('localization.currencyRate.manual'),
    },
  ];

  if (isLoading) {
    return <ModuleSkeleton moduleName={t('localization.currencyRates')} />;
  }
  if (isError && rates.length === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert error={error} onRetry={() => void refetch()} retrying={isFetching} />
      </div>
    );
  }

  const syncAttempts = extractRateAttempts(syncRate.error);
  const ageLabel = preview
    ? preview.ageDays === 0
      ? t('localization.currencyRate.today')
      : preview.ageDays === 1
        ? t('localization.currencyRate.yesterday')
        : translate('localization.currencyRate.daysOld', { count: preview.ageDays })
    : '';

  return (
    <div className="mx-auto flex h-full w-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('localization.currencyRates')}</h1>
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
      </div>

      <div className="flex-1 overflow-auto space-y-6 p-6">
        {currencyOptions.length === 0 && (
          <p
            role="alert"
            className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning"
          >
            {t('settings.currencies.noActiveCurrencies')}
          </p>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          <RateSettingsCard />
          <section className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-bold text-text-primary">
                {t('localization.currencyRate.manageRatesTitle')}
              </h2>
              <p className="mt-1 text-xs text-text-secondary">
                {t('localization.currencyRate.manageRatesDescription')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRateDrawerOpen(true)}
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {t('localization.currencyRate.openRateDrawer')}
            </button>
          </section>
        </div>

        <Drawer
          open={rateDrawerOpen}
          onClose={() => setRateDrawerOpen(false)}
          title={t('localization.currencyRate.manageRatesTitle')}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
            className="space-y-4"
          >
            <section className="rounded-lg border border-border bg-surface p-6">
              <h2 className="mb-4 text-sm font-bold text-text-primary">
                {t('localization.currencyRate.autoTitle')}
              </h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <FormSelect
                  form={form}
                  name="fromCurrency"
                  label={t('localization.currencyRate.from')}
                  options={currencyOptions}
                />
                <FormSelect
                  form={form}
                  name="toCurrency"
                  label={t('localization.currencyRate.to')}
                  options={currencyOptions}
                />
                <label className="w-full space-y-1 text-xs font-medium text-text-secondary">
                  <span>{t('localization.currencyRate.providerChain')}</span>
                  <select
                    value={providerChain}
                    onChange={(event) => setProviderChain(event.target.value)}
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <option value="automatic">{t('localization.currencyRate.automatic')}</option>
                    <option value="open-er-api">
                      {t('localization.currencyRate.openErFirst')}
                    </option>
                    <option value="frankfurter">
                      {t('localization.currencyRate.frankfurterFirst')}
                    </option>
                    <option value="manual">{t('localization.currencyRate.manualOnly')}</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  disabled={
                    previewRate.isPending ||
                    fromCurrency === toCurrency ||
                    providerChain === 'manual'
                  }
                  className="mt-auto h-[38px] rounded-lg border border-accent px-4 text-sm font-medium text-accent transition-colors hover:bg-accent-alpha disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {previewRate.isPending
                    ? t('common.loading')
                    : t('localization.currencyRate.previewAction')}
                </button>
              </div>

              {providerChain === 'manual' && (
                <p className="mt-3 text-sm text-text-secondary">
                  {t('localization.currencyRate.manualOnlyHint')}
                </p>
              )}
              {fromCurrency === toCurrency && (
                <p role="alert" className="mt-3 text-sm text-error">
                  Selecciona dos monedas diferentes.
                </p>
              )}

              {preview && (
                <div className="mt-4 rounded-lg border border-accent/30 bg-accent-alpha/40 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                        {t('localization.currencyRate.previewTitle')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-text-primary">
                        <span className="mr-2 text-sm font-medium text-text-secondary">
                          {t('localization.currencyRate.previewRate')}:
                        </span>
                        <span>{`1 ${preview.fromCurrency} = ${formatRate(preview.rate)} ${preview.toCurrency}`}</span>
                      </p>
                      <p className="mt-1 text-sm text-text-secondary">
                        {t('localization.currencyRate.previewPair')}:{' '}
                        {getCurrencyLabel(preview.fromCurrency, locale || 'es')} →{' '}
                        {getCurrencyLabel(preview.toCurrency, locale || 'es')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSyncConfirm}
                      disabled={syncRate.isPending}
                      className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {t('localization.currencyRate.confirmSync')}
                    </button>
                  </div>

                  <dl className="mt-4 grid gap-3 border-t border-border pt-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-text-secondary">
                        {t('localization.currencyRate.previewProvider')}
                      </dt>
                      <dd className="font-medium text-text-primary">{preview.providerName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-secondary">
                        {t('localization.currencyRate.previewDate')}
                      </dt>
                      <dd className="font-medium text-text-primary">{formatDate(preview.date)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-secondary">
                        {t('localization.currencyRate.previewAge')}
                      </dt>
                      <dd className="font-medium text-text-primary">{ageLabel}</dd>
                    </div>
                  </dl>
                  {preview.attempts.length > 0 && (
                    <div className="mt-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                      <p className="font-semibold">
                        {t('localization.currencyRate.fallbackTitle')}
                      </p>
                      <p className="mt-1">{t('localization.currencyRate.fallbackHint')}</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {preview.attempts.map((attempt) => (
                          <li key={attempt}>{attempt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="mt-3 text-xs text-text-secondary">
                    {translate('localization.currencyRate.maxAge', { days: preview.maxAgeDays })} ·{' '}
                    {t('localization.currencyRate.refreshWarning')}
                  </p>
                </div>
              )}

              {syncRate.isSuccess && syncRate.data && (
                <p className="mt-3 text-sm text-success">
                  {t('localization.currencyRate.saved')}: 1 {syncRate.data.fromCurrency} ={' '}
                  {formatRate(syncRate.data.rate)} {syncRate.data.toCurrency} ·{' '}
                  {syncRate.data.providerName}
                </p>
              )}
              {syncRate.isError && (
                <p className="mt-3 text-sm text-error">
                  Ningún proveedor respondió con una tasa vigente. Puedes registrar la tasa
                  manualmente o probar otro proveedor.
                  {syncAttempts.length > 0 && ` · ${syncAttempts.join(' | ')}`}
                </p>
              )}
            </section>

            <section className="rounded-lg border border-border bg-surface p-6">
              <h2 className="mb-4 text-sm font-bold text-text-primary">
                {t('localization.currencyRate.manualTitle')}
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                <FormInput
                  form={form}
                  name="rate"
                  type="number"
                  min="0.000001"
                  step="0.000001"
                  label={t('localization.currencyRate.rate')}
                  placeholder={t('localization.currencyRate.rate')}
                />
                <FormInput
                  form={form}
                  name="date"
                  type="date"
                  label={t('localization.currencyRate.date')}
                />
                <button
                  type="submit"
                  disabled={createRate.isPending || !rate || !date || fromCurrency === toCurrency}
                  className="mt-auto h-[38px] rounded-lg bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('common.create')}
                </button>
              </div>
              {serverError && (
                <p role="alert" className="mt-3 text-sm text-error">
                  {serverError}
                </p>
              )}
            </section>
          </form>
        </Drawer>

        {latestRate && (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {t('localization.currencyRate.latestTitle')}
            </p>
            <p className="mt-1 font-medium text-text-primary">
              1 {latestRate.fromCurrency} = {formatRate(latestRate.rate)} {latestRate.toCurrency} ·{' '}
              {formatDate(latestRate.date)}
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              {t('localization.currencyRate.source')}:{' '}
              {latestRate.provider ?? t('localization.currencyRate.manual')}
            </p>
          </div>
        )}

        <CurrencyRateHistoryChart
          rates={rates}
          baseCurrency={baseCurrency}
          currencies={referenceCurrencies}
        />

        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-bold text-text-primary">
            {t('localization.currencyRate.historyTitle')}
          </h2>
          <p className="mb-3 text-xs text-text-secondary">
            Las tasas se guardan por moneda y fecha. Cada fila conserva su procedencia: manual o el
            proveedor que respondió a la sincronización.
          </p>
          <label className="mb-3 flex w-full max-w-sm flex-col gap-1 text-xs font-medium text-text-secondary">
            <span>{t('localization.currencyRate.historyCurrencyFilter')}</span>
            <select
              value={currencyFilter}
              onChange={(event) => setCurrencyFilter(event.target.value)}
              className="rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <option value="all">{t('localization.currencyRate.historyAllCurrencies')}</option>
              {rateCurrencyOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <VirtualGrid
            columns={columns}
            data={pagination.pageItems}
            onSort={(col, dir) => {
              setSortColumn(String(col));
              setSortDirection(dir);
            }}
            sortColumn={sortColumn ?? undefined}
            sortDirection={sortDirection}
            loading={isLoading}
            emptyMessage={t('common.noResults')}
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
        </section>
      </div>
    </div>
  );
}
