import { Drawer, Switch } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { ArrowDown, ArrowUp, Landmark, Wallet, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ListPage } from '@/core/components/ListPage';
import { Modal } from '@/core/components/Modal';
import { AccountDetailDrawer } from '@/modules/cash/components/AccountDetailDrawer';
import { DestinationMixPanel } from '@/modules/cash/components/DestinationMixPanel';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useCreateBankAccount } from '@/modules/cash/hooks/useCreateBankAccount';
import { useCreateWallet } from '@/modules/cash/hooks/useCreateWallet';
import { usePaymentMethods, type PaymentMethod } from '@/modules/cash/hooks/usePaymentMethods';
import { useUpdateBankAccount } from '@/modules/cash/hooks/useUpdateBankAccount';
import { useUpdateWallet } from '@/modules/cash/hooks/useUpdateWallet';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import {
  applyServerErrors,
  clearServerErrors,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import {
  bankAccountFormSchema,
  type BankAccountFormValues,
} from '@/shared/validation/bank-account';

type AccountKind = 'BANK' | 'WALLET';
type WalletProvider = 'ZELLE' | 'ZINLI' | 'PAYPAL' | 'OTHER';

interface AccountRow {
  id: string;
  kind: AccountKind;
  name: string;
  detail: string;
  currency: string;
  balance: number;
  isActive: boolean;
  accountNumber: string;
  bankName: string;
  accountType: 'checking' | 'savings' | 'cash';
  provider: WalletProvider;
  reference: string;
}

function defaultValuesFor(baseCurrency: string): BankAccountFormValues {
  return {
    kind: 'BANK',
    name: '',
    currency: baseCurrency,
    isActive: true,
    accountNumber: '',
    bankName: '',
    accountType: 'checking',
    provider: 'OTHER',
    reference: '',
  };
}

const providerOptions: Array<{ value: WalletProvider; label: string }> = [
  { value: 'ZELLE', label: 'Zelle' },
  { value: 'ZINLI', label: 'Zinli' },
  { value: 'PAYPAL', label: 'PayPal' },
  { value: 'OTHER', label: 'Otro' },
];

export function BankAccountListView() {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const {
    data: accounts = [],
    isLoading: accountsLoading,
    refetch: refetchAccounts,
    isFetching: accountsFetching,
  } = useBankAccounts({ includeInactive: true });
  const {
    data: wallets = [],
    isLoading: walletsLoading,
    refetch: refetchWallets,
    isFetching: walletsFetching,
  } = useWallets({ includeInactive: true });
  const createAccount = useCreateBankAccount();
  const updateAccount = useUpdateBankAccount();
  const createWallet = useCreateWallet();
  const updateWallet = useUpdateWallet();
  const { data: methods = [] } = usePaymentMethods();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [detailAccount, setDetailAccount] = useState<AccountRow | null>(null);
  const [serverError, setServerError] = useState('');
  const [pendingDeactivate, setPendingDeactivate] = useState<{
    values: BankAccountFormValues;
    linked: PaymentMethod[];
  } | null>(null);
  const [deactivateLinkedMethods, setDeactivateLinkedMethods] = useState(false);

  const saveAccount = async (
    value: BankAccountFormValues,
    options?: { deactivateLinkedPaymentMethods?: boolean },
  ) => {
    setServerError('');
    const currency = normalizeCurrency(value.currency, baseCurrency);
    try {
      if (value.kind === 'BANK') {
        const data = {
          name: value.name.trim(),
          accountNumber: value.accountNumber?.trim() || '',
          bankName: value.bankName?.trim() || '',
          accountType: value.accountType || 'checking',
          currency,
          isActive: value.isActive,
          ...(options?.deactivateLinkedPaymentMethods
            ? { deactivateLinkedPaymentMethods: true }
            : {}),
        };
        if (editing?.kind === 'BANK') await updateAccount.mutateAsync({ id: editing.id, data });
        else
          await createAccount.mutateAsync({
            name: data.name,
            accountNumber: data.accountNumber,
            bankName: data.bankName,
            accountType: data.accountType,
            currency: data.currency,
            isActive: data.isActive,
          });
      } else {
        const data = {
          name: value.name.trim(),
          provider: value.provider || 'OTHER',
          reference: value.reference?.trim() || undefined,
          currency,
          isActive: value.isActive,
          ...(options?.deactivateLinkedPaymentMethods
            ? { deactivateLinkedPaymentMethods: true }
            : {}),
        };
        if (editing?.kind === 'WALLET') await updateWallet.mutateAsync({ id: editing.id, data });
        else
          await createWallet.mutateAsync({
            name: data.name,
            provider: data.provider,
            reference: data.reference,
            currency: data.currency,
            isActive: data.isActive,
          });
      }
      await Promise.all([refetchAccounts(), refetchWallets()]);
      form.reset(defaultValuesFor(baseCurrency));
      setEditing(null);
      setPendingDeactivate(null);
      setDeactivateLinkedMethods(false);
      setShowForm(false);
    } catch (error) {
      const result = applyServerErrors(form, error);
      setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
    }
  };

  const form = useForm({
    defaultValues: defaultValuesFor(baseCurrency),
    validators: { onSubmit: bankAccountFormSchema },
    onSubmit: async ({ value }) => {
      if (editing && editing.isActive && !value.isActive) {
        const linked = methods.filter(
          (m) =>
            m.isActive &&
            (editing.kind === 'BANK'
              ? m.defaultAccountId === editing.id
              : m.defaultWalletId === editing.id),
        );
        if (linked.length > 0) {
          setPendingDeactivate({ values: value, linked });
          setDeactivateLinkedMethods(false);
          return;
        }
      }
      await saveAccount(value);
    },
  });

  const kind = useStore(form.store, (state) => state.values.kind);
  const isActive = useStore(form.store, (state) => state.values.isActive);
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const rows = useMemo<AccountRow[]>(() => {
    const base: AccountRow[] = [
      ...accounts.map((account) => ({
        id: account.id,
        kind: 'BANK' as const,
        name: account.name || account.bankName,
        detail: `${account.bankName} · ${account.accountNumber}`,
        currency: normalizeCurrency(account.currency),
        balance: account.balance ?? 0,
        isActive: account.isActive,
        accountNumber: account.accountNumber ?? '',
        bankName: account.bankName ?? '',
        accountType: (account.accountType as 'checking' | 'savings' | 'cash') ?? 'checking',
        provider: 'OTHER' as const,
        reference: '',
      })),
      ...wallets.map((wallet) => ({
        id: wallet.id,
        kind: 'WALLET' as const,
        name: wallet.name,
        detail: `${providerOptions.find((option) => option.value === wallet.provider)?.label ?? wallet.provider}${wallet.reference ? ` · ${wallet.reference}` : ''}`,
        currency: normalizeCurrency(wallet.currency),
        balance: wallet.balance ?? 0,
        isActive: wallet.isActive,
        accountNumber: '',
        bankName: '',
        accountType: 'checking' as const,
        provider: (wallet.provider as WalletProvider) ?? 'OTHER',
        reference: wallet.reference ?? '',
      })),
    ];
    if (!sortColumn) return base;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...base].sort((a: any, b: any) => {
      const av = a?.[sortColumn];
      const bv = b?.[sortColumn];
      if (typeof av === 'number' && typeof bv === 'number') return dir * (av - bv);
      return (
        dir *
        String(av ?? '').localeCompare(String(bv ?? ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
    });
  }, [accounts, wallets, sortColumn, sortDirection]);

  const openDetail = (row: AccountRow) => {
    setDetailAccount(row);
  };

  const closeForm = () => {
    clearServerErrors(form);
    setServerError('');
    setEditing(null);
    setPendingDeactivate(null);
    setDeactivateLinkedMethods(false);
    form.reset(defaultValuesFor(baseCurrency));
    setShowForm(false);
  };

  const openCreateForm = () => {
    closeForm();
    setShowForm(true);
  };

  const openEditForm = (row: AccountRow) => {
    clearServerErrors(form);
    setServerError('');
    setEditing(row);
    setShowForm(true);
  };

  useEffect(() => {
    if (!showForm || !editing) return;

    form.reset(
      {
        kind: editing.kind,
        name: editing.name,
        currency: editing.currency,
        isActive: editing.isActive,
        accountNumber: editing.accountNumber,
        bankName: editing.bankName,
        accountType: editing.accountType,
        provider: editing.provider,
        reference: editing.reference,
      },
      { keepDefaultValues: true },
    );
  }, [showForm, editing, form]);

  const refresh = async () => {
    await Promise.all([refetchAccounts(), refetchWallets()]);
  };

  const isSaving =
    createAccount.isPending ||
    updateAccount.isPending ||
    createWallet.isPending ||
    updateWallet.isPending;

  const accountFields = (
    <form
      id="account-form"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-2 gap-4">
        <FormSelect
          form={form}
          name="kind"
          label="Tipo de cuenta"
          options={[
            { value: 'BANK', label: 'Banco' },
            { value: 'WALLET', label: 'Billetera' },
          ]}
        />
        <FormInput form={form} name="name" label={t('cash.bankAccounts.name')} required />
        <FormSelect
          form={form}
          name="currency"
          label={t('purchasing.priceListCurrency')}
          options={currencyOptions}
        />
        <div className="flex items-center gap-2 pt-7 text-sm text-text-primary">
          <Switch
            isSelected={isActive}
            onChange={(selected) => form.setFieldValue('isActive', selected)}
          >
            <Switch.Content className="flex cursor-pointer items-center gap-2">
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span>{t('cash.bankAccounts.active')}</span>
            </Switch.Content>
          </Switch>
        </div>
        {kind === 'BANK' ? (
          <>
            <FormInput form={form} name="bankName" label={t('cash.bankAccounts.bank')} required />
            <FormInput
              form={form}
              name="accountNumber"
              label={t('cash.bankAccounts.accountNumber')}
              required
            />
            <FormSelect
              form={form}
              name="accountType"
              label={t('cash.bankAccounts.type')}
              options={[
                { value: 'checking', label: t('cash.bankAccounts.types.checking') },
                { value: 'savings', label: t('cash.bankAccounts.types.savings') },
                { value: 'cash', label: t('cash.bankAccounts.types.cash') },
              ]}
            />
          </>
        ) : (
          <>
            <FormSelect form={form} name="provider" label="Proveedor" options={providerOptions} />
            <FormInput form={form} name="reference" label="Identificador / referencia" />
          </>
        )}
      </div>
      {serverError && (
        <p role="alert" className="text-sm text-error">
          {serverError}
        </p>
      )}
    </form>
  );

  return (
    <>
      <ListPage
        title={t('cash.bankAccounts.title')}
        subtitle={t('cash.bankAccounts.subtitle')}
        contentClassName="gap-4 overflow-y-auto"
        onRefresh={refresh}
        refreshing={accountsFetching || walletsFetching}
        toolbar={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-text-secondary">
              <span>{t('cash.bankAccounts.sortBy')}:</span>
              <select
                value={sortColumn ?? ''}
                onChange={(event) => setSortColumn(event.target.value || null)}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-text-primary"
              >
                <option value="">{t('cash.bankAccounts.sortDefault')}</option>
                <option value="name">{t('cash.bankAccounts.name')}</option>
                <option value="balance">{t('cash.bankAccounts.balance')}</option>
                <option value="kind">{t('cash.bankAccounts.sortKind')}</option>
                <option value="currency">{t('cash.bankAccounts.sortCurrency')}</option>
              </select>
            </label>
            <button
              type="button"
              disabled={!sortColumn}
              onClick={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))}
              aria-label={
                sortDirection === 'asc'
                  ? t('cash.bankAccounts.sortAscending')
                  : t('cash.bankAccounts.sortDescending')
              }
              title={
                sortDirection === 'asc'
                  ? t('cash.bankAccounts.sortAscending')
                  : t('cash.bankAccounts.sortDescending')
              }
              className="rounded-lg border border-border p-1.5 text-text-secondary transition-colors hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sortDirection === 'asc' ? (
                <ArrowUp size={14} aria-hidden="true" />
              ) : (
                <ArrowDown size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        }
        actions={
          <button
            onClick={openCreateForm}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
          >
            + {t('common.create')}
          </button>
        }
      >
        <DestinationMixPanel />
        {accountsLoading || walletsLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-40 animate-pulse rounded-2xl border border-border bg-surface-hover/40"
              />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-text-secondary">
            {t('cash.bankAccounts.empty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => {
              const isWallet = row.kind === 'WALLET';
              const Icon = isWallet ? Wallet : Landmark;
              return (
                <article
                  key={`${row.kind}-${row.id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isWallet
                            ? 'bg-accent-secondary-alpha text-accent-secondary'
                            : 'bg-info/10 text-info'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-text-primary">
                          {row.name || row.bankName || row.detail}
                        </p>
                        <p className="truncate text-xs text-text-secondary">
                          {isWallet ? 'Billetera' : 'Banco'} · {row.detail || '—'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        row.isActive
                          ? 'bg-success/10 text-success'
                          : 'bg-surface-hover text-text-secondary'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          row.isActive ? 'bg-success' : 'bg-text-muted'
                        }`}
                        aria-hidden="true"
                      />
                      {row.isActive ? t('cash.bankAccounts.active') : 'Inactiva'}
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-text-secondary">
                      {t('cash.bankAccounts.balance')}
                    </p>
                    <p className="text-xl font-bold text-text-primary">
                      {formatMoney(row.balance, row.currency)}
                    </p>
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <button
                      type="button"
                      onClick={() => openDetail(row)}
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent hover:text-accent"
                    >
                      {t('cash.bankAccounts.detailTitle')}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(row)}
                      className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent hover:text-accent"
                    >
                      {t('common.edit')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </ListPage>
      <Drawer.Root
        isOpen={showForm}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
      >
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[520px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {editing ? t('cash.bankAccounts.edit') : t('cash.bankAccounts.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                {accountFields}
              </Drawer.Body>
              <Drawer.Footer className="shrink-0 border-t border-border px-6 py-4">
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={closeForm}
                    className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    form="account-form"
                    disabled={isSaving}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                  >
                    {t('common.save')}
                  </button>
                </div>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
      <Modal
        open={!!pendingDeactivate}
        onClose={() => {
          setPendingDeactivate(null);
          setDeactivateLinkedMethods(false);
        }}
        title="Confirmar desactivación"
        size="md"
      >
        {pendingDeactivate && (
          <div className="space-y-4">
            <p className="text-sm text-text-primary">
              Esta cuenta está asociada a {pendingDeactivate.linked.length} método(s) de pago
              activo(s)
              {pendingDeactivate.linked.length > 0 && (
                <>
                  {' '}
                  (ej.{' '}
                  {pendingDeactivate.linked
                    .slice(0, 2)
                    .map((m) => m.name)
                    .join(', ')}
                  {pendingDeactivate.linked.length > 2 ? '…' : ''})
                </>
              )}
              . Si la desactivas, esos métodos no podrán usarse hasta que les asignes otra cuenta o
              los desactives.
            </p>
            <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-surface p-3 text-sm text-text-primary">
              <input
                type="checkbox"
                checked={deactivateLinkedMethods}
                onChange={(e) => setDeactivateLinkedMethods(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Desactivar también los {pendingDeactivate.linked.length} método(s) de pago
                vinculados
              </span>
            </label>
            <p className="text-xs text-text-secondary">
              Si no marcas esta opción, la cuenta se desactivará y los métodos asociados se marcarán
              con una alerta para reasignarlos.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingDeactivate(null);
                  setDeactivateLinkedMethods(false);
                }}
                className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!pendingDeactivate) return;
                  void saveAccount(pendingDeactivate.values, {
                    deactivateLinkedPaymentMethods: deactivateLinkedMethods,
                  });
                }}
                disabled={isSaving}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
              >
                {isSaving ? t('common.loading') : 'Desactivar cuenta'}
              </button>
            </div>
          </div>
        )}
      </Modal>
      <AccountDetailDrawer
        kind={detailAccount?.kind ?? 'BANK'}
        accountId={detailAccount?.id ?? null}
        isOpen={!!detailAccount}
        onClose={() => setDetailAccount(null)}
      />
    </>
  );
}
