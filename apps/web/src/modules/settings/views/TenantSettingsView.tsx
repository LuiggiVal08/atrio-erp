import { Switch } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import {
  Settings,
  Building2,
  Blocks,
  SlidersHorizontal,
  Package,
  ShoppingCart,
  Receipt,
  Coins,
  Bell,
  Palette,
  ArrowRight,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import { useState, useRef, useMemo, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Combobox } from '@/core/components/Combobox';
import { toastService } from '@/core/services/toast-service';
import { useThemeStore, accentOptions, type BackdropMode } from '@/core/store/theme-store';
import { useTenantStore } from '@/core/tenant/store';
import {
  useCashDenominations,
  useUpsertCashDenomination,
} from '@/modules/cash/hooks/useCashSession';
import { useBranches } from '@/modules/inventory/hooks/useBranches';
import {
  useTenantCurrencies,
  useEffectiveCurrencies,
  useSetTenantCurrency,
  useSetBranchCurrency,
  usePricingCurrency,
  useSetPricingCurrency,
  enablePricingCurrencyIfNeeded,
  getPricingCurrencyOptions,
  pricingCurrencyHintKey,
} from '@/modules/localization/hooks/useCurrencyConfig';
import {
  FormCheckbox,
  FormInput,
  FormSelect,
  applyServerErrors,
  resolveServerErrorMessage,
} from '@/shared/form';
import { controlClass } from '@/shared/form/styles';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  getActiveCurrencyOptions,
  getCurrencyLabel,
  getCurrencyOptions,
} from '@/shared/lib/currency';
import {
  companySettingsSchema,
  fiscalSettingsSchema,
  generalSettingsSchema,
  inventorySettingsSchema,
  salesSettingsSchema,
  systemSettingsSchema,
  type CompanySettingsValues,
  type FiscalSettingsValues,
  type GeneralSettingsValues,
  type InventorySettingsValues,
  type SalesSettingsValues,
  type SystemSettingsValues,
} from '@/shared/validation/tenant-settings';

import {
  useTenant,
  useUpdateTenant,
  useTenantModules,
  useUpdateTenantModules,
} from '../hooks/useTenant';
import { BaseCurrencyChangeDialog } from './BaseCurrencyChangeDialog';

const MODULES = [
  { id: 'reports', label: 'settings.modules.reports' },
  { id: 'sales', label: 'settings.modules.sales' },
  { id: 'inventory', label: 'settings.modules.inventory' },
  { id: 'purchasing', label: 'settings.modules.purchasing' },
  { id: 'cash', label: 'settings.modules.cash' },
  { id: 'localization', label: 'settings.modules.localization' },
  { id: 'clients', label: 'settings.modules.clients' },
  { id: 'vendors', label: 'settings.modules.vendors' },
  { id: 'hr', label: 'settings.modules.hr' },
  { id: 'audit', label: 'settings.modules.audit' },
];

interface SidebarTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ size: number }>;
}

interface SidebarGroup {
  label: string;
  tabs: SidebarTab[];
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    label: 'settings.groups.general',
    tabs: [
      { id: 'company', label: 'settings.tabs.company', icon: Building2 },
      { id: 'fiscal', label: 'settings.tabs.fiscal', icon: Receipt },
    ],
  },
  {
    label: 'settings.groups.currencies',
    tabs: [{ id: 'currencies', label: 'settings.tabs.currencies', icon: Coins }],
  },
  {
    label: 'settings.groups.preferences',
    tabs: [{ id: 'general', label: 'settings.tabs.general', icon: SlidersHorizontal }],
  },
  {
    label: 'settings.groups.modules',
    tabs: [{ id: 'modules', label: 'settings.tabs.modules', icon: Blocks }],
  },
  {
    label: 'settings.groups.theme',
    tabs: [{ id: 'theme', label: 'settings.tabs.theme', icon: Palette }],
  },
  {
    label: 'settings.groups.system',
    tabs: [{ id: 'system', label: 'settings.tabs.system', icon: Settings }],
  },
  {
    label: 'settings.groups.sales',
    tabs: [{ id: 'sales', label: 'settings.tabs.sales', icon: ShoppingCart }],
  },
  {
    label: 'settings.groups.inventory',
    tabs: [{ id: 'inventory', label: 'settings.tabs.inventory', icon: Package }],
  },
];

const ALL_SECTIONS = SIDEBAR_GROUPS.flatMap((g) => g.tabs);

function useScrollSpy(sectionIds: string[], offset = 120): string | null {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActive(visible[0].target.id);
        }
      },
      { rootMargin: `-${offset}px 0px -40% 0px`, threshold: 0 },
    );

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [sectionIds, offset]);

  return active;
}

function getExistingSettings(tenant: unknown): Record<string, any> {
  return ((tenant as any)?.settings as Record<string, any>) || {};
}

function SettingsCard({
  title,
  subtitle,
  children,
  onSave,
  isPending,
  isSuccess,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  onSave: () => void;
  isPending: boolean;
  isSuccess: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-border bg-surface shadow-sm">
      <div className="p-6">
        <h2 className="mb-1 text-base font-bold text-text-primary">{title}</h2>
        <p className="mb-6 text-sm text-text-muted">{subtitle}</p>
        {children}
        <div className="mt-8 flex items-center gap-3 border-t border-border pt-5">
          <button
            onClick={onSave}
            disabled={isPending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent/90 disabled:opacity-50"
          >
            {isPending ? t('common.loading') : t('common.save')}
          </button>
          {isSuccess && <span className="text-xs text-success">{t('settings.saved')}</span>}
        </div>
      </div>
    </div>
  );
}

function toComboboxOptions(options: Array<{ value: string; label: string }>) {
  return options.map((option) => ({ id: option.value, name: option.label }));
}

function CurrencyConfigCard({
  branchId,
  onBranchChange,
}: {
  branchId: string;
  onBranchChange: (id: string) => void;
}) {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { data: currencies = [], isPending: currenciesPending } = useTenantCurrencies();
  const { data: branches = [] } = useBranches(true);
  const { data: effective = [], isPending: effectivePending } = useEffectiveCurrencies(branchId);
  const setTenantCurrency = useSetTenantCurrency();
  const setBranchCurrency = useSetBranchCurrency();
  const [baseChangeTarget, setBaseChangeTarget] = useState<string | null>(null);
  const { data: pricing } = usePricingCurrency(branchId || null);
  const setPricingCurrency = useSetPricingCurrency();

  const baseCurrency = currencies.find((currency) => currency.isBase)?.currency ?? '';
  const pricingCurrency = pricing?.currency ?? baseCurrency;
  const pricingHint = t(pricingCurrencyHintKey(pricing?.source ?? 'base'))
    .replace('{code}', pricingCurrency)
    .replace('{base}', baseCurrency);
  const tenantEnabled = (currency: string) =>
    currencies.find((item) => item.currency === currency)?.isEnabled ?? false;
  const catalogOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const activeTenantCurrencies = currencies.filter(
    (currency) => currency.isBase || currency.isEnabled,
  );
  const activeEffectiveCurrencies = effective.filter(
    (currency) => currency.isBase || currency.isEnabled,
  );
  const activeTenantOptions = useMemo(
    () => getActiveCurrencyOptions(currencies, locale || 'es'),
    [currencies, locale],
  );
  const tenantAddOptions = catalogOptions.filter(
    (option) => !activeTenantOptions.some((active) => active.value === option.value),
  );
  const branchAddOptions = catalogOptions.filter(
    (option) => !activeEffectiveCurrencies.some((currency) => currency.currency === option.value),
  );
  const branchOptions = branches.map((branch) => ({ id: branch.id, name: branch.name }));
  const pricingCurrencyOptions = useMemo(
    () => getPricingCurrencyOptions(activeTenantCurrencies, locale || 'es'),
    [activeTenantCurrencies, locale],
  );

  const handlePricingCurrencyChange = async (currency: string) => {
    try {
      const nextCurrency = currency || null;
      if (nextCurrency) {
        await enablePricingCurrencyIfNeeded({
          currency: nextCurrency,
          baseCurrency,
          currencies,
          effective,
          branchId: branchId || undefined,
          enableTenant: (code) =>
            setTenantCurrency.mutateAsync({ currency: code, isEnabled: true }),
          enableBranch: (id, code) =>
            setBranchCurrency.mutateAsync({ branchId: id, currency: code, isEnabled: true }),
        });
      }
      await setPricingCurrency.mutateAsync({
        currency: nextCurrency,
        ...(branchId ? { branchId } : {}),
      });
    } catch {
      toastService.error(t('common.error'), t('settings.currencies.saveError'));
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
      <h2 className="mb-1 text-base font-bold text-text-primary">
        {t('settings.currencies.title')}
      </h2>
      <p className="mb-6 text-sm text-text-muted">{t('settings.currencies.subtitle')}</p>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">
              {t('settings.currencies.tenantTitle')}
            </p>
            <div className="w-56">
              <Combobox
                value={baseCurrency}
                onChange={(value) => {
                  if (value && value !== baseCurrency) setBaseChangeTarget(value);
                }}
                options={toComboboxOptions(activeTenantOptions)}
                placeholder={t('settings.currencies.baseCurrency')}
                aria-label={t('settings.currencies.baseCurrency')}
              />
            </div>
          </div>
          <Combobox
            value=""
            onChange={(currency) => {
              if (currency) setTenantCurrency.mutate({ currency, isEnabled: true });
            }}
            options={toComboboxOptions(tenantAddOptions)}
            placeholder={t('settings.currencies.addCurrency')}
            aria-label={t('settings.currencies.addCurrency')}
          />
          {currenciesPending && (
            <p className="text-sm text-text-secondary">{t('common.loading')}</p>
          )}
          {!currenciesPending && currencies.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-text-secondary">
              {t('settings.currencies.empty')}
            </p>
          )}
          <p className="text-xs font-medium text-text-secondary">
            {t('settings.currencies.activeCurrencies')}
          </p>
          {activeTenantCurrencies.map((currency) => (
            <div
              key={currency.id}
              className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2"
            >
              <span className="text-sm text-text-primary">
                {getCurrencyLabel(currency.currency, locale || 'es')}
              </span>
              <div className="flex items-center gap-2">
                {currency.isBase && (
                  <span className="rounded bg-accent-alpha px-2 py-0.5 text-[10px] font-semibold uppercase text-accent">
                    {t('settings.currencies.baseBadge')}
                  </span>
                )}
                {!currency.isBase && (
                  <Switch
                    isSelected={currency.isEnabled}
                    isDisabled={setTenantCurrency.isPending}
                    onChange={(enabled) =>
                      setTenantCurrency.mutate({ currency: currency.currency, isEnabled: enabled })
                    }
                    aria-label={getCurrencyLabel(currency.currency, locale || 'es')}
                  >
                    <Switch.Content>
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                    </Switch.Content>
                  </Switch>
                )}
              </div>
            </div>
          ))}
          <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="settings-reference-currency" className="text-text-secondary">
                {t('settings.currencies.referenceCurrency')}
              </label>
              <select
                id="settings-reference-currency"
                value={pricingCurrency}
                onChange={(event) => void handlePricingCurrencyChange(event.target.value)}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-text-primary"
              >
                <option value="">{t('settings.currencies.inheritCurrency')}</option>
                {pricingCurrencyOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1.5 text-text-muted">{pricingHint}</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">
              {t('settings.currencies.branchTitle')}
            </p>
            <div className="w-56">
              <Combobox
                value={branchId}
                onChange={onBranchChange}
                options={branchOptions}
                placeholder={t('settings.currencies.selectBranch')}
                aria-label={t('settings.currencies.selectBranch')}
              />
            </div>
          </div>
          {!branchId && (
            <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-text-secondary">
              {t('settings.currencies.selectBranchHint')}
            </p>
          )}
          {branchId && effectivePending && (
            <p className="text-sm text-text-secondary">{t('common.loading')}</p>
          )}
          {branchId && !effectivePending && (
            <>
              <Combobox
                value=""
                onChange={(currency) => {
                  if (currency) {
                    setBranchCurrency.mutate({ branchId, currency, isEnabled: true });
                  }
                }}
                options={toComboboxOptions(branchAddOptions)}
                placeholder={t('settings.currencies.addCurrency')}
                aria-label={t('settings.currencies.addCurrency')}
              />
              {activeEffectiveCurrencies.map((currency) => {
                const label = tenantEnabled(currency.currency)
                  ? getCurrencyLabel(currency.currency, locale || 'es')
                  : `${getCurrencyLabel(currency.currency, locale || 'es')} · ${t('settings.currencies.branchOnlyBadge')}`;
                return (
                  <div
                    key={currency.currency}
                    className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2"
                  >
                    <span className="text-sm text-text-primary">{label}</span>
                    <div className="flex items-center gap-2">
                      {currency.isBase && (
                        <span className="rounded bg-accent-alpha px-2 py-0.5 text-[10px] font-semibold uppercase text-accent">
                          {t('settings.currencies.baseBadge')}
                        </span>
                      )}
                      {!currency.isBase && (
                        <Switch
                          isSelected={currency.isEnabled}
                          isDisabled={setBranchCurrency.isPending}
                          onChange={(enabled) =>
                            setBranchCurrency.mutate({
                              branchId,
                              currency: currency.currency,
                              isEnabled: enabled,
                            })
                          }
                          aria-label={label}
                        >
                          <Switch.Content>
                            <Switch.Control>
                              <Switch.Thumb />
                            </Switch.Control>
                          </Switch.Content>
                        </Switch>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
          <p className="text-xs text-text-muted">{t('settings.currencies.branchHint')}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => navigate('/localization/taxes')}
        className="mt-6 flex w-full items-center justify-between rounded-lg border border-border bg-canvas px-4 py-3 text-left text-sm text-text-primary transition-colors hover:border-accent hover:bg-surface-hover focus:outline-none focus:ring-2 focus:ring-accent/40"
      >
        <span>{t('settings.currencies.taxesLink')}</span>
        <ArrowRight size={16} className="text-accent" />
      </button>

      <BaseCurrencyChangeDialog
        open={Boolean(baseChangeTarget)}
        target={baseChangeTarget}
        currentBase={baseCurrency}
        pivotCurrency={
          pricing?.currency && pricing.currency !== baseCurrency ? pricing.currency : null
        }
        onClose={() => setBaseChangeTarget(null)}
        onChanged={() => {
          setBaseChangeTarget(null);
          toastService.success(t('common.saved'));
        }}
      />
    </div>
  );
}

function CashDenominationsCard({ branchId }: { branchId: string }) {
  const { t, locale } = useTranslation();
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const { data: effectiveCurrencies = [] } = useEffectiveCurrencies(branchId);
  const currencySource = branchId ? effectiveCurrencies : tenantCurrencies;
  const options = useMemo(
    () => getActiveCurrencyOptions(currencySource, locale || 'es'),
    [currencySource, locale],
  );
  const [currency, setCurrency] = useState('');
  const [value, setValue] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const selectedCurrency = currency || options[0]?.value || '';
  const { data: denominations = [] } = useCashDenominations(
    selectedCurrency || undefined,
    showInactive,
  );
  const upsertDenomination = useUpsertCashDenomination();
  const visible = denominations
    .filter((denomination) => denomination.currency === selectedCurrency)
    .sort((left, right) => right.denomValue - left.denomValue);

  const save = async (denomination: number, isActive: boolean) => {
    try {
      await upsertDenomination.mutateAsync({ currency: selectedCurrency, denomination, isActive });
    } catch {
      toastService.error(t('common.error'), t('settings.currencies.saveError'));
    }
  };

  const add = async () => {
    const denomination = Number(value);
    if (!selectedCurrency || !Number.isFinite(denomination) || denomination <= 0) return;
    await save(denomination, true);
    setValue('');
  };

  const inactiveLabel = showInactive
    ? t('settings.currencies.hideInactive')
    : t('settings.currencies.showInactive');

  return (
    <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
      <h2 className="mb-1 text-base font-bold text-text-primary">
        {t('settings.currencies.denominationsTitle')}
      </h2>
      <p className="mb-1 text-sm text-text-muted">
        {t('settings.currencies.denominationsSubtitle')}
      </p>
      <p className="mb-6 text-xs text-text-muted">
        {t('settings.currencies.denominationsBranchHint')}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={selectedCurrency}
          onChange={(event) => setCurrency(event.target.value)}
          aria-label={t('settings.currencies.activeCurrencies')}
          className="rounded-lg border border-border bg-canvas px-2 py-1 text-xs text-text-primary"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0"
          step="any"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t('settings.currencies.denominationValue')}
          aria-label={t('settings.currencies.denominationValue')}
          className="w-32 rounded-lg border border-border bg-canvas px-2 py-1 text-xs text-text-primary"
        />
        <button
          type="button"
          disabled={upsertDenomination.isPending || !selectedCurrency}
          onClick={() => void add()}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent disabled:opacity-50"
        >
          {t('settings.currencies.addDenomination')}
        </button>
        <button
          type="button"
          onClick={() => setShowInactive((current) => !current)}
          aria-label={inactiveLabel}
          aria-pressed={showInactive}
          title={inactiveLabel}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-text-secondary transition-colors hover:text-text-primary"
        >
          {showInactive ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
        </button>
      </div>
      {options.length === 0 && (
        <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-text-secondary">
          {t('settings.currencies.noActiveCurrencies')}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((denomination) => (
          <div
            key={denomination.id}
            className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2"
          >
            <span className="text-sm text-text-primary">
              {denomination.denomValue.toLocaleString(locale || 'es', { maximumFractionDigits: 2 })}
            </span>
            <div className="flex items-center gap-2">
              {!denomination.isActive && (
                <span className="text-[10px] text-text-muted">
                  {t('settings.currencies.inactive')}
                </span>
              )}
              <Switch
                isSelected={denomination.isActive}
                isDisabled={upsertDenomination.isPending}
                onChange={(isActive) => void save(denomination.denomValue, isActive)}
                aria-label={denomination.denomValue.toLocaleString(locale || 'es', {
                  maximumFractionDigits: 2,
                })}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SidebarNav({
  groups,
  activeSection,
  onNavigate,
}: {
  groups: SidebarGroup[];
  activeSection: string | null;
  onNavigate: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav className="sticky top-0 flex w-[240px] shrink-0 flex-col self-start overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <div className="border-b border-border bg-gradient-to-r from-accent-alpha to-transparent px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-on-accent shadow-sm">
            <Settings size={18} />
          </div>
          <span className="text-sm font-bold text-text-primary">{t('settings.title')}</span>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {groups.map((group) => (
          <div key={group.label} className="mb-4 last:mb-0">
            <p className="mb-1 px-2 text-[11px] font-bold uppercase tracking-widest text-text-muted">
              {t(group.label)}
            </p>
            {group.tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onNavigate(tab.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-accent-alpha text-accent shadow-sm'
                      : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                  }`}
                >
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded ${isActive ? 'text-accent' : 'text-text-muted'}`}
                  >
                    <Icon size={18} />
                  </div>
                  {t(tab.label)}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

export function TenantSettingsView() {
  const { t, locale } = useTranslation();
  const tenantId = useTenantStore((s) => s.activeTenantId);
  const { data: tenant, isLoading } = useTenant(tenantId);
  const updateTenant = useUpdateTenant(tenantId);
  const { data: modulesData } = useTenantModules(tenantId);
  const updateModules = useUpdateTenantModules(tenantId);
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const currencyOptions = useMemo(
    () => getActiveCurrencyOptions(tenantCurrencies, locale || 'es'),
    [tenantCurrencies, locale],
  );

  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [serverError, setServerError] = useState('');
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const initializedRef = useRef(false);
  const modulesInitializedRef = useRef(false);

  const trackSave = async (section: string, save: () => Promise<void>) => {
    setSavedSection(null);
    setSavingSection(section);
    try {
      await save();
    } finally {
      setSavingSection(null);
    }
  };

  const saveError = (form: Parameters<typeof applyServerErrors>[0], error: unknown) => {
    const result = applyServerErrors(form, error);
    setServerError(resolveServerErrorMessage(result, 'No se pudo guardar la configuración.'));
  };

  const companyForm = useForm({
    defaultValues: {
      legalName: '',
      taxId: '',
      timezone: '',
    } as CompanySettingsValues,
    validators: { onSubmit: companySettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          legalName: value.legalName.trim(),
          taxId: value.taxId.trim(),
          timezone: value.timezone,
        });
        setSavedSection('company');
      } catch (error) {
        saveError(companyForm, error);
      }
    },
  });

  const generalForm = useForm({
    defaultValues: {
      language: 'es',
      stockThreshold: undefined,
      lowStockAlerts: true,
      stockAlertEmail: false,
      stockAlertRecipients: '',
    } as GeneralSettingsValues,
    validators: { onSubmit: generalSettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          settings: {
            ...getExistingSettings(tenant),
            language: value.language,
            stockThreshold: Number(value.stockThreshold ?? 0),
            lowStockAlerts: value.lowStockAlerts,
            stockAlertEmail: value.stockAlertEmail,
            stockAlertRecipients: value.stockAlertRecipients.trim(),
          },
        });
        setSavedSection('general');
      } catch (error) {
        saveError(generalForm, error);
      }
    },
  });

  const inventoryForm = useForm({
    defaultValues: {
      defaultCostMethod: 'weighted_average',
      allowNegativeStock: false,
    } as InventorySettingsValues,
    validators: { onSubmit: inventorySettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          settings: {
            ...getExistingSettings(tenant),
            defaultCostMethod: value.defaultCostMethod,
            allowNegativeStock: value.allowNegativeStock,
          },
        });
        setSavedSection('inventory');
      } catch (error) {
        saveError(inventoryForm, error);
      }
    },
  });

  const salesForm = useForm({
    defaultValues: {
      defaultDocType: 'sales_invoice',
      receiptFooter: '',
      enableCommissions: false,
      defaultPaymentTerms: 'cash',
      autoInvoiceNumbering: true,
    } as SalesSettingsValues,
    validators: { onSubmit: salesSettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          settings: {
            ...getExistingSettings(tenant),
            defaultDocType: value.defaultDocType,
            receiptFooter: value.receiptFooter,
            enableCommissions: value.enableCommissions,
            defaultPaymentTerms: value.defaultPaymentTerms,
            autoInvoiceNumbering: value.autoInvoiceNumbering,
          },
        });
        setSavedSection('sales');
      } catch (error) {
        saveError(salesForm, error);
      }
    },
  });

  const fiscalForm = useForm({
    defaultValues: {
      defaultVatRate: undefined,
      autoWithholding: false,
      defaultContributorType: 'ordinary',
      country: 'VE',
      isSpecialTaxpayer: false,
    } as FiscalSettingsValues,
    validators: { onSubmit: fiscalSettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          isSpecialTaxpayer: value.isSpecialTaxpayer,
          settings: {
            ...getExistingSettings(tenant),
            defaultVatRate: Number(value.defaultVatRate ?? 0),
            autoWithholding: value.autoWithholding,
            defaultContributorType: value.defaultContributorType,
          },
        });
        setSavedSection('fiscal');
      } catch (error) {
        saveError(fiscalForm, error);
      }
    },
  });

  const systemForm = useForm({
    defaultValues: {
      sessionTimeout: undefined,
      enableAudit: true,
    } as SystemSettingsValues,
    validators: { onSubmit: systemSettingsSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await updateTenant.mutateAsync({
          settings: {
            ...getExistingSettings(tenant),
            sessionTimeout: Number(value.sessionTimeout ?? 0),
            enableAudit: value.enableAudit,
          },
        });
        setSavedSection('system');
      } catch (error) {
        saveError(systemForm, error);
      }
    },
  });

  const stockAlertEmail = useStore(generalForm.store, (state) => state.values.stockAlertEmail);
  const defaultContributorType = useStore(
    fiscalForm.store,
    (state) => state.values.defaultContributorType,
  );
  const isSpecialTaxpayer = useStore(fiscalForm.store, (state) => state.values.isSpecialTaxpayer);

  const {
    mode: themeMode,
    primary,
    secondary,
    backdrop,
    setMode: setThemeMode,
    setPrimary,
    setSecondary,
    setBackdrop,
  } = useThemeStore();

  const sectionIds = useMemo(() => ALL_SECTIONS.map((s) => s.id), []);
  const activeSection = useScrollSpy(sectionIds);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tenant || tenantCurrencies.length === 0 || initializedRef.current) return;
    initializedRef.current = true;
    const s = getExistingSettings(tenant);

    companyForm.reset(
      {
        legalName: tenant.legalName ?? '',
        taxId: tenant.taxId ?? '',
        timezone: tenant.timezone ?? '',
      },
      { keepDefaultValues: true },
    );

    generalForm.reset(
      {
        language: s.language || 'es',
        stockThreshold: s.stockThreshold === undefined ? undefined : Number(s.stockThreshold),
        lowStockAlerts: s.lowStockAlerts !== false,
        stockAlertEmail: s.stockAlertEmail === true,
        stockAlertRecipients: s.stockAlertRecipients || '',
      },
      { keepDefaultValues: true },
    );

    inventoryForm.reset(
      {
        defaultCostMethod: s.defaultCostMethod || 'weighted_average',
        allowNegativeStock: s.allowNegativeStock === true,
      },
      { keepDefaultValues: true },
    );

    salesForm.reset(
      {
        defaultDocType: s.defaultDocType || 'sales_invoice',
        receiptFooter: s.receiptFooter || '',
        enableCommissions: s.enableCommissions === true,
        defaultPaymentTerms: s.defaultPaymentTerms || 'cash',
        autoInvoiceNumbering: s.autoInvoiceNumbering !== false,
      },
      { keepDefaultValues: true },
    );

    fiscalForm.reset(
      {
        defaultVatRate: s.defaultVatRate === undefined ? undefined : Number(s.defaultVatRate),
        autoWithholding: s.autoWithholding === true,
        defaultContributorType: s.defaultContributorType || 'ordinary',
        country: tenant?.country ?? 'VE',
        isSpecialTaxpayer: tenant?.isSpecialTaxpayer === true,
      },
      { keepDefaultValues: true },
    );

    systemForm.reset(
      {
        sessionTimeout: s.sessionTimeout === undefined ? undefined : Number(s.sessionTimeout),
        enableAudit: s.enableAudit !== false,
      },
      { keepDefaultValues: true },
    );
  }, [
    tenant,
    tenantCurrencies,
    currencyOptions,
    companyForm,
    generalForm,
    inventoryForm,
    salesForm,
    fiscalForm,
    systemForm,
  ]);

  useEffect(() => {
    if (!modulesData || modulesInitializedRef.current) return;
    modulesInitializedRef.current = true;
    setSelectedModules(modulesData.enabledModules);
  }, [modulesData]);

  const handleNavigate = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (!tenantId) {
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        {t('common.noTenantSelected')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        {t('common.loading')}
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        {t('common.error')}
      </div>
    );
  }

  const fiscalFeatures = tenant.localization?.features;
  const hasAutomaticWithholdings =
    fiscalFeatures?.hasAutomaticWithholdings ??
    fiscalFeatures?.supportsAutomaticWithholdings ??
    false;
  const requiresIgtf = fiscalFeatures?.requiresIgtf ?? fiscalFeatures?.requiresIGTF ?? false;
  const supportsSpecialTaxpayer =
    fiscalFeatures?.supportsSpecialTaxpayer ??
    fiscalFeatures?.requiresSpecialTaxpayerForWithholdings ??
    false;
  const showIgtfWarning =
    (requiresIgtf && defaultContributorType === 'special') ||
    (supportsSpecialTaxpayer && isSpecialTaxpayer);

  const toggleModule = (id: string) => {
    setSelectedModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
  };

  const handleModulesSave = () => {
    void trackSave('modules', async () => {
      await updateModules.mutateAsync(selectedModules);
      setSavedSection('modules');
    });
  };

  return (
    <div ref={scrollContainerRef} className="mx-auto flex h-full w-full gap-8 overflow-y-auto p-6">
      <SidebarNav
        groups={SIDEBAR_GROUPS}
        activeSection={activeSection}
        onNavigate={handleNavigate}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-6 pb-24">
        {serverError && (
          <p
            role="alert"
            className="rounded-lg border border-error/30 bg-error-alpha px-4 py-3 text-sm text-error"
          >
            {serverError}
          </p>
        )}
        <section id="company">
          <SettingsCard
            title={t('settings.company.title')}
            subtitle={t('settings.company.subtitle')}
            onSave={() => void trackSave('company', () => companyForm.handleSubmit())}
            isPending={savingSection === 'company'}
            isSuccess={savedSection === 'company'}
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <FormInput
                form={companyForm}
                name="legalName"
                label={t('settings.company.legalName')}
                required
              />
              <FormInput form={companyForm} name="taxId" label={t('settings.company.taxId')} />
              <FormSelect
                form={companyForm}
                name="timezone"
                label={t('settings.company.timezone')}
                required
                options={[
                  { value: 'America/Caracas', label: 'America/Caracas (UTC−4)' },
                  { value: 'America/Bogota', label: 'America/Bogota (UTC−5)' },
                  { value: 'America/New_York', label: 'America/New_York (UTC−5/−4)' },
                  { value: 'UTC', label: 'UTC' },
                ]}
              />
            </div>
          </SettingsCard>
        </section>

        <section id="fiscal">
          <SettingsCard
            title={t('settings.fiscal.title')}
            subtitle={t('settings.fiscal.subtitle')}
            onSave={() => void trackSave('fiscal', () => fiscalForm.handleSubmit())}
            isPending={savingSection === 'fiscal'}
            isSuccess={savedSection === 'fiscal'}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                <FormInput
                  form={fiscalForm}
                  name="defaultVatRate"
                  label={t('settings.fiscal.defaultVatRate')}
                  type="number"
                  min={0}
                  max={100}
                />
                <FormSelect
                  form={fiscalForm}
                  name="defaultContributorType"
                  label={t('settings.fiscal.defaultContributorType')}
                  options={[
                    { value: 'ordinary', label: t('settings.fiscal.contributorTypes.ordinary') },
                    { value: 'formal', label: t('settings.fiscal.contributorTypes.formal') },
                    { value: 'special', label: t('settings.fiscal.contributorTypes.special') },
                  ]}
                />
                <FormInput form={fiscalForm} name="country" label="País fiscal (ISO 2)" disabled />
                <label
                  htmlFor="settings-fiscal-base-currency"
                  className="grid gap-1.5 text-sm font-medium text-text-secondary"
                >
                  Moneda base
                  <input
                    id="settings-fiscal-base-currency"
                    value={tenant.baseCurrency}
                    readOnly
                    aria-readonly="true"
                    className={controlClass}
                  />
                </label>
              </div>
              <p className="text-xs text-text-muted">
                El país fiscal y la moneda base se asignan automáticamente según la localización de
                la empresa.
              </p>
              {supportsSpecialTaxpayer && (
                <FormCheckbox
                  form={fiscalForm}
                  name="isSpecialTaxpayer"
                  label="¿Es Contribuyente Especial (Agente de Retención SENIAT)?"
                />
              )}
              {hasAutomaticWithholdings && (
                <FormCheckbox
                  form={fiscalForm}
                  name="autoWithholding"
                  label={t('settings.fiscal.autoWithholding')}
                />
              )}
              {showIgtfWarning && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary"
                >
                  <AlertTriangle
                    size={18}
                    className="mt-0.5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <p className="leading-relaxed">
                    Al operar como Contribuyente Especial, debes revisar tus{' '}
                    <Link
                      to="/cash/payment-methods"
                      className="font-semibold text-warning underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning"
                    >
                      Métodos de Pago
                    </Link>{' '}
                    en divisas para activar el cobro del <strong>IGTF (3%)</strong>, y configurar
                    las retenciones de IVA correspondientes en tus proveedores.
                  </p>
                </div>
              )}
            </div>
          </SettingsCard>
        </section>

        <section id="currencies" className="space-y-6">
          <CurrencyConfigCard branchId={selectedBranchId} onBranchChange={setSelectedBranchId} />
          <CashDenominationsCard branchId={selectedBranchId} />
        </section>

        <section id="general">
          <SettingsCard
            title={t('settings.general.title')}
            subtitle={t('settings.general.subtitle')}
            onSave={() => void trackSave('general', () => generalForm.handleSubmit())}
            isPending={savingSection === 'general'}
            isSuccess={savedSection === 'general'}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-5">
                <FormSelect
                  form={generalForm}
                  name="language"
                  label={t('settings.general.language')}
                  options={[
                    { value: 'es', label: 'Español' },
                    { value: 'en', label: 'English' },
                  ]}
                />
                <FormInput
                  form={generalForm}
                  name="stockThreshold"
                  label={t('settings.general.stockThreshold')}
                  type="number"
                  min={0}
                />
              </div>
              <FormCheckbox
                form={generalForm}
                name="lowStockAlerts"
                label={t('settings.general.lowStockAlerts')}
              />
            </div>
            <div className="mt-6 border-t border-border pt-6">
              <h3 className="mb-1 text-sm font-bold text-text-primary">
                <Bell size={16} className="mr-1.5 inline-block text-accent" />
                {t('settings.notifications.title')}
              </h3>
              <p className="mb-4 text-sm text-text-muted">{t('settings.notifications.subtitle')}</p>
              <div className="space-y-4">
                <FormCheckbox
                  form={generalForm}
                  name="stockAlertEmail"
                  label={t('settings.notifications.stockAlertEmail')}
                />
                {stockAlertEmail && (
                  <FormInput
                    form={generalForm}
                    name="stockAlertRecipients"
                    label={t('settings.notifications.stockAlertRecipients')}
                    placeholder="correo@ejemplo.com, otro@ejemplo.com"
                  />
                )}
              </div>
            </div>
          </SettingsCard>
        </section>

        <section id="modules">
          <div className="rounded-lg border border-border bg-surface shadow-sm">
            <div className="p-6">
              <h2 className="mb-1 text-base font-bold text-text-primary">
                {t('settings.modules.title')}
              </h2>
              <p className="mb-6 text-sm text-text-muted">{t('settings.modules.subtitle')}</p>
              <div className="grid grid-cols-2 gap-3">
                {MODULES.map((mod) => {
                  const enabled = selectedModules.includes(mod.id);
                  return (
                    <div
                      key={mod.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        enabled
                          ? 'border-accent/30 bg-accent-alpha'
                          : 'border-border bg-canvas hover:border-text-muted'
                      }`}
                    >
                      <Switch
                        isSelected={enabled}
                        onChange={() => toggleModule(mod.id)}
                        aria-label={t(mod.label)}
                        className="w-full"
                      >
                        <Switch.Content className="flex w-full cursor-pointer items-center gap-3">
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                          <span className="text-sm text-text-primary">{t(mod.label)}</span>
                        </Switch.Content>
                      </Switch>
                    </div>
                  );
                })}
              </div>
              <div className="mt-8 flex items-center gap-3 border-t border-border pt-5">
                <button
                  onClick={handleModulesSave}
                  disabled={savingSection === 'modules'}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent/90 disabled:opacity-50"
                >
                  {savingSection === 'modules' ? t('common.loading') : t('common.save')}
                </button>
                {savedSection === 'modules' && (
                  <span className="text-xs text-success">{t('settings.saved')}</span>
                )}
              </div>
            </div>
          </div>
        </section>

        <section id="theme">
          <SettingsCard
            title={t('settings.theme.title')}
            subtitle={t('settings.theme.subtitle')}
            onSave={() => {}}
            isPending={false}
            isSuccess={false}
          >
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="settings-theme-mode"
                  className="mb-1 block text-sm font-medium text-text-secondary"
                >
                  Modo
                </label>
                <select
                  id="settings-theme-mode"
                  value={themeMode}
                  onChange={(e) => setThemeMode(e.target.value as any)}
                  className="w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-text-primary focus:border-accent focus:outline-none"
                >
                  <option value="light">Claro</option>
                  <option value="dark">Oscuro</option>
                  <option value="system">Sistema</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="settings-theme-primary"
                    className="mb-1 block text-sm font-medium text-text-secondary"
                  >
                    Color principal
                  </label>
                  <select
                    id="settings-theme-primary"
                    value={primary}
                    onChange={(e) => setPrimary(e.target.value as any)}
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-text-primary focus:border-accent focus:outline-none"
                  >
                    {accentOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="settings-theme-secondary"
                    className="mb-1 block text-sm font-medium text-text-secondary"
                  >
                    Color secundario
                  </label>
                  <select
                    id="settings-theme-secondary"
                    value={secondary}
                    onChange={(e) => setSecondary(e.target.value as any)}
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-text-primary focus:border-accent focus:outline-none"
                  >
                    {accentOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-xs text-text-secondary">
                El secundario se usa para destacar elementos fuera de lo cotidiano (ej. la card o
                KPI más importante).
              </p>
              <div>
                <label
                  htmlFor="settings-theme-backdrop"
                  className="mb-1 block text-sm font-medium text-text-secondary"
                >
                  Fondo de pantalla
                </label>
                <select
                  id="settings-theme-backdrop"
                  value={backdrop}
                  onChange={(e) => setBackdrop(e.target.value as BackdropMode)}
                  className="w-full rounded-lg border border-border bg-canvas px-3 py-2.5 text-sm text-text-primary focus:border-accent focus:outline-none"
                >
                  <option value="neutral">Neutro (sin acento de fondo)</option>
                  <option value="primary">Acento principal (radial con formas)</option>
                  <option value="secondary">Acento secundario (radial con formas)</option>
                </select>
              </div>
            </div>
          </SettingsCard>
        </section>

        <section id="system">
          <SettingsCard
            title={t('settings.system.title')}
            subtitle={t('settings.system.subtitle')}
            onSave={() => void trackSave('system', () => systemForm.handleSubmit())}
            isPending={savingSection === 'system'}
            isSuccess={savedSection === 'system'}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-5">
                <FormInput
                  form={systemForm}
                  name="sessionTimeout"
                  label={t('settings.system.sessionTimeout')}
                  type="number"
                  min={1}
                />
              </div>
              <FormCheckbox
                form={systemForm}
                name="enableAudit"
                label={t('settings.system.enableAudit')}
              />
            </div>
          </SettingsCard>
        </section>

        <section id="sales">
          <SettingsCard
            title={t('settings.sales.title')}
            subtitle={t('settings.sales.subtitle')}
            onSave={() => void trackSave('sales', () => salesForm.handleSubmit())}
            isPending={savingSection === 'sales'}
            isSuccess={savedSection === 'sales'}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-5">
                <FormSelect
                  form={salesForm}
                  name="defaultDocType"
                  label={t('settings.sales.defaultDocType')}
                  options={[
                    { value: 'sales_invoice', label: t('settings.sales.docTypes.salesInvoice') },
                    { value: 'delivery_order', label: t('settings.sales.docTypes.deliveryOrder') },
                  ]}
                />
                <FormSelect
                  form={salesForm}
                  name="defaultPaymentTerms"
                  label={t('settings.sales.defaultPaymentTerms')}
                  options={[
                    { value: 'cash', label: t('settings.sales.paymentTerms.cash') },
                    { value: 'credit_15', label: t('settings.sales.paymentTerms.credit15') },
                    { value: 'credit_30', label: t('settings.sales.paymentTerms.credit30') },
                    { value: 'credit_45', label: t('settings.sales.paymentTerms.credit45') },
                  ]}
                />
              </div>
              <FormInput
                form={salesForm}
                name="receiptFooter"
                label={t('settings.sales.receiptFooter')}
                placeholder={t('settings.sales.receiptFooterPlaceholder')}
              />
              <FormCheckbox
                form={salesForm}
                name="enableCommissions"
                label={t('settings.sales.enableCommissions')}
              />
              <FormCheckbox
                form={salesForm}
                name="autoInvoiceNumbering"
                label={t('settings.sales.autoInvoiceNumbering')}
              />
            </div>
          </SettingsCard>
        </section>

        <section id="inventory">
          <SettingsCard
            title={t('settings.inventory.title')}
            subtitle={t('settings.inventory.subtitle')}
            onSave={() => void trackSave('inventory', () => inventoryForm.handleSubmit())}
            isPending={savingSection === 'inventory'}
            isSuccess={savedSection === 'inventory'}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-5">
                <FormSelect
                  form={inventoryForm}
                  name="defaultCostMethod"
                  label={t('settings.inventory.defaultCostMethod')}
                  options={[
                    {
                      value: 'weighted_average',
                      label: t('settings.inventory.costMethods.weightedAverage'),
                    },
                    { value: 'fifo', label: t('settings.inventory.costMethods.fifo') },
                    { value: 'standard', label: t('settings.inventory.costMethods.standard') },
                  ]}
                />
              </div>
              <FormCheckbox
                form={inventoryForm}
                name="allowNegativeStock"
                label={t('settings.inventory.allowNegativeStock')}
              />
            </div>
          </SettingsCard>
        </section>
      </div>
    </div>
  );
}
