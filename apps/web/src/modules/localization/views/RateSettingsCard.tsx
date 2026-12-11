import { Switch } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Drawer } from '@/core/components/Drawer';
import { useTenantStore } from '@/core/tenant/store';
import { useTenantCurrencies } from '@/modules/localization/hooks/useCurrencyConfig';
import { useTenant, useUpdateTenant } from '@/modules/settings/hooks/useTenant';
import { FormSelect, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getActiveCurrencyOptions } from '@/shared/lib/currency';
import {
  financialSettingsSchema,
  type FinancialSettingsValues,
} from '@/shared/validation/tenant-settings';

interface ExchangeRateProviderConfig {
  id: string;
  name: string;
  urlTemplate: string;
  ratePath: string;
  datePath: string;
  apiKeyHeader: string;
  apiKey: string;
  enabled: boolean;
}

function getExistingSettings(tenant: unknown): Record<string, any> {
  return ((tenant as any)?.settings as Record<string, any>) || {};
}

function CheckboxField({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="rounded-lg border border-border bg-canvas p-3">
      <Switch id={id} isSelected={checked} onChange={onChange} className="w-full">
        <Switch.Content className="flex w-full cursor-pointer items-center gap-3">
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <span className="text-sm text-text-primary">{label}</span>
        </Switch.Content>
      </Switch>
    </div>
  );
}

export function RateSettingsCard() {
  const { t, locale } = useTranslation();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  const updateTenant = useUpdateTenant(tenantId);
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const currencyOptions = useMemo(
    () => getActiveCurrencyOptions(tenantCurrencies, locale || 'es'),
    [tenantCurrencies, locale],
  );
  const [customRateProviders, setCustomRateProviders] = useState<ExchangeRateProviderConfig[]>([]);
  const [serverError, setServerError] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const initializedForRef = useRef<string | null>(null);

  const form = useForm({
    defaultValues: {
      foreignCurrency: 'USD',
      exchangeRateProviders: 'automatic',
    } as FinancialSettingsValues,
    validators: { onSubmit: financialSettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      setIsSaved(false);
      try {
        await updateTenant.mutateAsync({
          settings: {
            ...getExistingSettings(tenant),
            foreignCurrency: value.foreignCurrency,
            exchangeRateProviders: value.exchangeRateProviders,
            exchangeRateProviderConfig: { providers: customRateProviders },
          },
        });
        setIsSaved(true);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(
          resolveServerErrorMessage(result, 'No se pudo guardar la configuración de tasas.'),
        );
      }
    },
  });

  useEffect(() => {
    if (!tenantId || !tenant || tenantCurrencies.length === 0) return;
    if (initializedForRef.current === tenantId) return;
    initializedForRef.current = tenantId;

    const settings = getExistingSettings(tenant);
    const baseCurrencyCode = tenantCurrencies.find((currency) => currency.isBase)?.currency;
    const configuredForeignCurrency = settings.foreignCurrency || 'USD';
    const foreignCurrency = currencyOptions.some(
      (option) => option.value === configuredForeignCurrency,
    )
      ? configuredForeignCurrency
      : (currencyOptions.find((option) => option.value !== baseCurrencyCode)?.value ??
        baseCurrencyCode ??
        'USD');
    form.reset(
      {
        foreignCurrency,
        exchangeRateProviders: settings.exchangeRateProviders || 'automatic',
      },
      { keepDefaultValues: true },
    );

    const providerConfig = settings.exchangeRateProviderConfig?.providers;
    setCustomRateProviders(
      Array.isArray(providerConfig)
        ? providerConfig.map((provider: any) => ({
            id: String(provider.id || ''),
            name: String(provider.name || ''),
            urlTemplate: String(provider.urlTemplate || ''),
            ratePath: String(provider.ratePath || ''),
            datePath: String(provider.datePath || ''),
            apiKeyHeader: String(provider.apiKeyHeader || ''),
            apiKey: String(provider.apiKey || ''),
            enabled: provider.enabled !== false,
          }))
        : [],
    );
  }, [tenantId, tenant, tenantCurrencies, currencyOptions, form]);

  const updateProvider = (index: number, changes: Partial<ExchangeRateProviderConfig>) => {
    setCustomRateProviders((providers) =>
      providers.map((provider, i) => (i === index ? { ...provider, ...changes } : provider)),
    );
  };

  const providerOrder = useStore(form.store, (state) => state.values.exchangeRateProviders);
  const foreignCurrency = useStore(form.store, (state) => state.values.foreignCurrency);

  return (
    <>
      <section className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-bold text-text-primary">
            {t('localization.currencyRate.configTitle')}
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            {t('localization.currencyRate.configSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Settings2 size={15} aria-hidden="true" />
          {t('localization.currencyRate.configureProviders')}
        </button>
      </section>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t('localization.currencyRate.configTitle')}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="space-y-5"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <FormSelect
              form={form}
              name="foreignCurrency"
              label={t('settings.financial.foreignCurrency')}
              options={currencyOptions}
            />
            <FormSelect
              form={form}
              name="exchangeRateProviders"
              label={t('localization.currencyRate.providerOrder')}
              options={[
                { value: 'automatic', label: t('localization.currencyRate.automatic') },
                { value: 'open-er-api', label: t('localization.currencyRate.openErFirst') },
                { value: 'frankfurter', label: t('localization.currencyRate.frankfurterFirst') },
                { value: 'custom', label: t('localization.currencyRate.customProviders') },
                { value: 'manual', label: t('localization.currencyRate.manualOnly') },
              ]}
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-medium text-text-primary">
                  {t('localization.currencyRate.customProviders')}
                </h3>
                <p className="mt-0.5 text-xs text-text-secondary">
                  {t('localization.currencyRate.customProvidersHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCustomRateProviders((providers) => [
                    ...providers,
                    {
                      id: `custom-${Date.now()}`,
                      name: '',
                      urlTemplate: '',
                      ratePath: '',
                      datePath: '',
                      apiKeyHeader: '',
                      apiKey: '',
                      enabled: true,
                    },
                  ])
                }
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary hover:bg-surface-hover"
              >
                <Plus size={15} />
                {t('localization.currencyRate.addCustomProvider')}
              </button>
            </div>

            {customRateProviders.length === 0 && (
              <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-text-secondary">
                {t('localization.currencyRate.noCustomProviders')}
              </p>
            )}

            {customRateProviders.map((provider, index) => (
              <div
                key={provider.id}
                className="space-y-3 rounded-lg border border-border bg-canvas p-4"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.providerName')}</span>
                    <input
                      value={provider.name}
                      onChange={(event) => updateProvider(index, { name: event.target.value })}
                      placeholder="Mi proveedor"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.providerId')}</span>
                    <input
                      value={provider.id}
                      onChange={(event) =>
                        updateProvider(index, {
                          id: event.target.value.trim().replace(/\s+/g, '-'),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary md:col-span-2">
                    <span>{t('localization.currencyRate.providerUrl')}</span>
                    <input
                      value={provider.urlTemplate}
                      onChange={(event) =>
                        updateProvider(index, { urlTemplate: event.target.value })
                      }
                      placeholder="https://api.example.com/latest/{from}/{to}"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.ratePath')}</span>
                    <input
                      value={provider.ratePath}
                      onChange={(event) => updateProvider(index, { ratePath: event.target.value })}
                      placeholder="rates.VES"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.datePath')}</span>
                    <input
                      value={provider.datePath}
                      onChange={(event) => updateProvider(index, { datePath: event.target.value })}
                      placeholder="date"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.apiKeyHeader')}</span>
                    <input
                      value={provider.apiKeyHeader}
                      onChange={(event) =>
                        updateProvider(index, { apiKeyHeader: event.target.value })
                      }
                      placeholder="X-API-Key"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-text-secondary">
                    <span>{t('localization.currencyRate.apiKey')}</span>
                    <input
                      type="password"
                      value={provider.apiKey}
                      onChange={(event) => updateProvider(index, { apiKey: event.target.value })}
                      placeholder="••••••••"
                      autoComplete="off"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between">
                  <CheckboxField
                    id={`rate-provider-enabled-${provider.id}`}
                    label={t('localization.currencyRate.providerEnabled')}
                    checked={provider.enabled}
                    onChange={(enabled) => updateProvider(index, { enabled })}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCustomRateProviders((providers) => providers.filter((_, i) => i !== index))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-error-alpha hover:text-error"
                    aria-label={`${t('localization.currencyRate.removeProvider')} ${provider.name || index + 1}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {serverError && (
            <p role="alert" className="text-sm text-error">
              {serverError}
            </p>
          )}

          <div className="flex items-center gap-3 border-t border-border pt-5">
            <button
              type="submit"
              disabled={updateTenant.isPending || !foreignCurrency || !providerOrder}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent/90 disabled:opacity-50"
            >
              {updateTenant.isPending ? t('common.loading') : t('common.save')}
            </button>
            {isSaved && <span className="text-xs text-success">{t('settings.saved')}</span>}
          </div>
        </form>
      </Drawer>
    </>
  );
}
