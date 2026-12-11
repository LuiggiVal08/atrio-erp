import { useForm, useStore } from '@tanstack/react-form';
import { useMemo, useState } from 'react';

import { ListPage } from '@/core/components/ListPage';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import { useBranches } from '@/modules/inventory/hooks/useBranches';
import { applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions } from '@/shared/lib/currency';
import { quickPaymentFormSchema, type QuickPaymentFormValues } from '@/shared/validation/services';

import { BillsButton, CatalogButton } from '../components/NavigationButtons';
import { QuickPaymentForm } from '../components/QuickPaymentForm';
import { useQuickServicePayment, useServices } from '../hooks/useServices';

const defaultsFor = (baseCurrency: string): QuickPaymentFormValues => ({
  serviceId: '',
  name: '',
  period: '',
  amount: 0,
  currency: baseCurrency,
  paymentMethod: 'cash',
  destinationType: 'CASH_DRAWER',
  cashRegisterId: '',
  destinationId: '',
  paymentReference: '',
  dueDate: '',
  branchId: '',
  defaultAmount: undefined,
  notes: '',
});

export function QuickPaymentView() {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const [serverError, setServerError] = useState('');
  const servicesQuery = useServices();
  const quickPay = useQuickServicePayment();
  const registers = useCashRegisters();
  const banks = useBankAccounts();
  const wallets = useWallets();
  const branchesQuery = useBranches();
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const services = servicesQuery.data ?? [];
  const branchOptions = useMemo(
    () => [
      { value: '', label: t('services.companyWide') },
      ...(branchesQuery.data ?? []).map((branch) => ({ value: branch.id, label: branch.name })),
    ],
    [branchesQuery.data, t],
  );

  const form = useForm({
    defaultValues: defaultsFor(baseCurrency),
    validators: { onSubmit: quickPaymentFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await quickPay.mutateAsync({
          serviceId: value.serviceId || undefined,
          name: value.serviceId ? undefined : value.name,
          period: value.period,
          amount: value.amount,
          currency: value.currency,
          paymentMethod: value.paymentMethod,
          destinationType: value.destinationType,
          destinationId: value.destinationId || undefined,
          cashRegisterId: value.cashRegisterId || undefined,
          paymentReference: value.paymentReference || undefined,
          exchangeRate: value.exchangeRate,
          rateReason: value.rateReason,
          defaultAmount: value.defaultAmount ?? value.amount,
          dueDate: value.dueDate || undefined,
          branchId: value.branchId || undefined,
          notes: value.notes,
        });
        form.reset({ ...defaultsFor(baseCurrency), period: '', amount: 0 });
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('services.payError')));
      }
    },
  });

  const selectedServiceId = useStore(form.store, (state) => state.values.serviceId);

  return (
    <ListPage
      title={t('services.quickPay')}
      subtitle={t('services.quickPayHint')}
      contentPadding={false}
      contentClassName="overflow-y-auto p-6"
      actions={
        <>
          <CatalogButton />
          <BillsButton />
        </>
      }
    >
      <QuickPaymentForm
        form={form}
        services={services}
        branchOptions={branchOptions}
        currencyOptions={currencyOptions}
        registerOptions={(registers.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
        bankOptions={(banks.data ?? []).map((b) => ({
          value: b.id,
          label: `${b.bankName} · ${b.accountNumber}`,
        }))}
        walletOptions={(wallets.data ?? []).map((w) => ({ value: w.id, label: w.name }))}
        selectedServiceId={selectedServiceId}
        serverError={serverError}
        pending={quickPay.isPending}
        onSubmit={() => void form.handleSubmit()}
      />
    </ListPage>
  );
}
