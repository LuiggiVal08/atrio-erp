import { type AnyReactForm } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import type { ServiceBill } from '../hooks/useServices';
import { PaymentFields } from './PaymentFields';

interface Option {
  value: string;
  label: string;
}

export function BillPaymentPanel({
  form,
  selected,
  currencyOptions,
  registerOptions,
  bankOptions,
  walletOptions,
  serverError,
  pending,
  locale,
  onSubmit,
}: {
  form: AnyReactForm;
  selected: ServiceBill | null;
  currencyOptions: Option[];
  registerOptions: Option[];
  bankOptions: Option[];
  walletOptions: Option[];
  serverError: string;
  pending: boolean;
  locale: string;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="shrink-0 rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[11px] font-semibold text-text-secondary">
            {selected
              ? `${t('services.pay')} · ${selected.serviceName} (${selected.period})`
              : t('services.selectBill')}
          </h2>
          {selected && (
            <p className="mt-0.5 text-[13px] text-text-secondary">
              {selected.branchName ?? t('services.companyWide')} · {t('services.amountLeft')}{' '}
              <span className="font-semibold tabular-nums text-text-primary">
                {formatMoney(selected.balance, selected.currency, 2, locale)}
              </span>
            </p>
          )}
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="space-y-3"
      >
        <PaymentFields
          form={form}
          currencyOptions={currencyOptions}
          registerOptions={registerOptions}
          bankOptions={bankOptions}
          walletOptions={walletOptions}
          labels={{
            amount: t('services.amount'),
            currency: t('services.currency'),
            paymentMethod: t('services.paymentMethod'),
            destination: t('services.destination'),
            reference: t('services.reference'),
            cashRegister: t('services.cashRegister'),
            bankAccount: t('services.bankAccount'),
            wallet: t('services.wallet'),
            externalHint: t('services.externalHint'),
          }}
        />
        {serverError && (
          <p role="alert" className="text-xs text-error">
            {serverError}
          </p>
        )}
        <button
          type="submit"
          disabled={!selected || pending}
          className="inline-flex items-center rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? t('common.saving') : t('services.pay')}
        </button>
      </form>
    </section>
  );
}
