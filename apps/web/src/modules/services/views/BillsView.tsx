import { useForm } from '@tanstack/react-form';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import { applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions } from '@/shared/lib/currency';
import { payBillFormSchema, type PayBillFormValues } from '@/shared/validation/services';

import { BillPaymentPanel } from '../components/BillPaymentPanel';
import { BillsTable } from '../components/BillsTable';
import { CatalogButton, NewBillButton, QuickPayButton } from '../components/NavigationButtons';
import { usePayBill, useServiceBills, type ServiceBill } from '../hooks/useServices';

const defaultsFor = (baseCurrency: string): PayBillFormValues => ({
  amount: 0,
  currency: baseCurrency,
  paymentMethod: 'cash',
  destinationType: 'CASH_DRAWER',
  cashRegisterId: '',
  destinationId: '',
  paymentReference: '',
});

const FIELD_CLASS =
  'rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary focus:border-accent focus:outline-none';

export function BillsView() {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const [searchParams] = useSearchParams();
  const serviceId = searchParams.get('service') ?? '';
  const prefilledBillId = searchParams.get('bill');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<ServiceBill | null>(null);
  const [serverError, setServerError] = useState('');

  const billsQuery = useServiceBills({ status: status || undefined, serviceId });
  const registers = useCashRegisters();
  const banks = useBankAccounts();
  const wallets = useWallets();
  const pay = usePayBill();

  const bills = useMemo(() => billsQuery.data ?? [], [billsQuery.data]);
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const registerOptions = (registers.data ?? []).map((r) => ({ value: r.id, label: r.name }));
  const bankOptions = (banks.data ?? []).map((b) => ({
    value: b.id,
    label: `${b.bankName} · ${b.accountNumber}`,
  }));
  const walletOptions = (wallets.data ?? []).map((w) => ({ value: w.id, label: w.name }));

  const form = useForm({
    defaultValues: defaultsFor(baseCurrency),
    validators: { onSubmit: payBillFormSchema },
    onSubmit: async ({ value }) => {
      if (!selected) return;
      setServerError('');
      try {
        await pay.mutateAsync({
          billId: selected.id,
          data: {
            amount: value.amount,
            currency: value.currency,
            paymentMethod: value.paymentMethod,
            destinationType: value.destinationType,
            destinationId: value.destinationId || undefined,
            cashRegisterId: value.cashRegisterId || undefined,
            paymentReference: value.paymentReference || undefined,
            exchangeRate: value.exchangeRate,
            rateReason: value.rateReason,
          },
        });
        setSelected(null);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('services.payError')));
      }
    },
  });

  const selectBill = useCallback(
    (bill: ServiceBill) => {
      setSelected(bill);
      setServerError('');
      form.reset({
        ...defaultsFor(baseCurrency),
        amount: bill.balance,
        currency: bill.currency,
      });
    },
    [baseCurrency, form],
  );

  useEffect(() => {
    if (!prefilledBillId) return;
    const match = bills.find((bill) => bill.id === prefilledBillId);
    if (match && selected?.id !== match.id) selectBill(match);
  }, [prefilledBillId, bills, selected?.id, selectBill]);

  if (billsQuery.isPending && bills.length === 0) {
    return <ModuleSkeleton moduleName={t('services.bills')} />;
  }

  if (billsQuery.isError && bills.length === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert
          error={billsQuery.error}
          onRetry={() => void billsQuery.refetch()}
          retrying={billsQuery.isFetching}
        />
      </div>
    );
  }

  return (
    <ListPage
      title={t('services.bills')}
      subtitle={t('services.billsHint')}
      onRefresh={() => void billsQuery.refetch()}
      refreshing={billsQuery.isFetching}
      contentPadding={false}
      contentClassName="gap-4 overflow-y-auto p-6"
      actions={
        <>
          <CatalogButton />
          <QuickPayButton />
          <NewBillButton />
        </>
      }
      toolbar={
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-6 py-2">
          <label htmlFor="service-bill-status" className="text-[11px] text-text-secondary">
            {t('services.status')}
          </label>
          <select
            id="service-bill-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className={FIELD_CLASS}
          >
            <option value="">{t('services.all')}</option>
            <option value="PENDING">{t('services.pending')}</option>
            <option value="OVERDUE">{t('services.overdue')}</option>
            <option value="PAID">{t('services.paid')}</option>
          </select>
          {serviceId && (
            <span className="inline-flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-[11px] text-text-secondary">
              {bills[0]?.serviceName ?? serviceId}
              <Link
                to="/services/bills"
                aria-label={t('services.all')}
                className="font-semibold text-text-primary hover:text-accent"
              >
                ×
              </Link>
            </span>
          )}
          <span className="ml-auto text-[11px] text-text-secondary">{bills.length}</span>
        </div>
      }
    >
      {billsQuery.isError && (
        <ReadErrorAlert
          error={billsQuery.error}
          onRetry={() => void billsQuery.refetch()}
          retrying={billsQuery.isFetching}
          className="shrink-0"
        />
      )}
      <BillsTable
        bills={bills}
        selectedId={selected?.id ?? null}
        onSelect={selectBill}
        locale={locale}
      />
      <BillPaymentPanel
        form={form}
        selected={selected}
        currencyOptions={currencyOptions}
        registerOptions={registerOptions}
        bankOptions={bankOptions}
        walletOptions={walletOptions}
        serverError={serverError}
        pending={pay.isPending}
        locale={locale}
        onSubmit={() => void form.handleSubmit()}
      />
    </ListPage>
  );
}
