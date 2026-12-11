import { FormInput, FormSelect, type AnyReactForm, type FormSelectOption } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';

import type { ServiceItem } from '../hooks/useServices';
import { PaymentFields } from './PaymentFields';

type EditableForm = AnyReactForm & {
  setFieldValue: (field: any, value: any) => void;
};

export function QuickPaymentForm({
  form,
  services,
  branchOptions,
  currencyOptions,
  registerOptions,
  bankOptions,
  walletOptions,
  selectedServiceId,
  serverError,
  pending,
  onSubmit,
}: {
  form: EditableForm;
  services: ServiceItem[];
  branchOptions: FormSelectOption[];
  currencyOptions: FormSelectOption[];
  registerOptions: FormSelectOption[];
  bankOptions: FormSelectOption[];
  walletOptions: FormSelectOption[];
  selectedServiceId?: string;
  serverError: string;
  pending: boolean;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="space-y-4"
      >
        <div className="grid gap-3 md:grid-cols-2">
          <FormSelect
            form={form}
            name="serviceId"
            label={t('services.service')}
            options={services.map((service) => ({
              value: service.id,
              label: `${service.name} · ${service.branchName ?? t('services.companyWide')}`,
            }))}
            placeholder={t('services.newServiceOption')}
            onValueChange={(serviceId) => {
              const service = services.find((item) => item.id === serviceId);
              if (service) {
                form.setFieldValue('currency', service.currency);
                form.setFieldValue('defaultAmount', service.defaultAmount);
                form.setFieldValue('branchId', service.branchId ?? '');
              }
            }}
          />
          {!selectedServiceId && (
            <FormInput form={form} name="name" label={t('services.name')} required />
          )}
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <FormInput
            form={form}
            name="period"
            label={t('services.period')}
            placeholder="2026-11"
            required
          />
          <FormInput
            form={form}
            name="amount"
            label={t('services.serviceAmount')}
            type="number"
            min={0.01}
            step="0.01"
            required
          />
          <FormInput form={form} name="dueDate" label={t('services.dueDate')} type="date" />
          <FormSelect
            form={form}
            name="branchId"
            label={t('services.branch')}
            options={branchOptions}
          />
        </div>
        <PaymentFields
          form={form}
          currencyOptions={currencyOptions}
          registerOptions={registerOptions}
          bankOptions={bankOptions}
          walletOptions={walletOptions}
          labels={{
            amount: t('services.paymentAmount'),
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
        <FormInput form={form} name="notes" label={t('services.notes')} multiline rows={2} />
        {serverError && (
          <p role="alert" className="text-xs text-error">
            {serverError}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? t('common.saving') : t('services.pay')}
        </button>
      </form>
    </section>
  );
}
