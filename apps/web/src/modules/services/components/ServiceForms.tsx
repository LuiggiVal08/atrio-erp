import { useEffect, useRef } from 'react';
import { FormInput, FormSelect, type AnyReactForm, type FormSelectOption } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { periodicityOptions } from '@/shared/validation/services';
import type { ServiceItem } from '../hooks/useServices';

type EditableForm = AnyReactForm & {
  setFieldValue: (field: any, value: any) => void;
};

interface ServiceFormsProps {
  serviceForm: AnyReactForm;
  billForm: EditableForm;
  services: ServiceItem[];
  branchOptions: FormSelectOption[];
  currencyOptions: FormSelectOption[];
  serviceError: string;
  billError: string;
  servicePending: boolean;
  billPending: boolean;
  selectedServiceId: string;
  focus?: string | null;
  onServiceSubmit: () => void;
  onBillSubmit: () => void;
}

export function ServiceForms({
  serviceForm,
  billForm,
  services,
  branchOptions,
  currencyOptions,
  serviceError,
  billError,
  servicePending,
  billPending,
  selectedServiceId,
  focus,
  onServiceSubmit,
  onBillSubmit,
}: ServiceFormsProps) {
  const { t } = useTranslation();
  const serviceRef = useRef<HTMLDivElement>(null);
  const billRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = focus === 'service' ? serviceRef.current : focus === 'bill' ? billRef.current : null;
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')?.focus();
  }, [focus]);

  return (
    <div className="grid shrink-0 gap-4 lg:grid-cols-2">
      <section ref={serviceRef} className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-[11px] font-semibold text-text-secondary">
          {t('services.newService')}
        </h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onServiceSubmit();
          }}
          className="mt-3 space-y-3"
        >
          <FormInput form={serviceForm} name="name" label={t('services.name')} required />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormSelect
              form={serviceForm}
              name="currency"
              label={t('services.currency')}
              options={currencyOptions}
              required
            />
            <FormSelect
              form={serviceForm}
              name="periodicity"
              label={t('services.periodicity')}
              options={periodicityOptions.map((value) => ({
                value,
                label: t(`services.periodicityValues.${value}`),
              }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormInput
              form={serviceForm}
              name="defaultAmount"
              label={t('services.defaultAmount')}
              type="number"
              min={0}
              step="0.01"
            />
            <FormSelect
              form={serviceForm}
              name="branchId"
              label={t('services.branch')}
              options={branchOptions}
            />
          </div>
          {serviceError && (
            <p role="alert" className="text-xs text-error">
              {serviceError}
            </p>
          )}
          <button
            type="submit"
            disabled={servicePending}
            className="inline-flex items-center rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('services.createService')}
          </button>
        </form>
      </section>

      <section ref={billRef} className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-[11px] font-semibold text-text-secondary">
          {t('services.newBill')}
        </h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onBillSubmit();
          }}
          className="mt-3 space-y-3"
        >
          <FormSelect
            form={billForm}
            name="serviceId"
            label={t('services.service')}
            options={services.map((service) => ({
              value: service.id,
              label: `${service.name} · ${service.branchName ?? t('services.companyWide')}`,
            }))}
            placeholder={t('services.selectService')}
            onValueChange={(serviceId) => {
              const service = services.find((item) => item.id === serviceId);
              if (service) {
                billForm.setFieldValue('currency', service.currency);
                billForm.setFieldValue('branchId', service.branchId ?? '');
              }
            }}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormInput
              form={billForm}
              name="period"
              label={t('services.period')}
              placeholder="2026-11"
              required
            />
            <FormInput
              form={billForm}
              name="amount"
              label={t('services.amount')}
              type="number"
              min={0.01}
              step="0.01"
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormSelect
              form={billForm}
              name="currency"
              label={t('services.currency')}
              options={currencyOptions}
              required
            />
            <FormInput form={billForm} name="dueDate" label={t('services.dueDate')} type="date" />
          </div>
          <FormSelect
            form={billForm}
            name="branchId"
            label={t('services.branch')}
            options={branchOptions}
          />
          <FormInput form={billForm} name="notes" label={t('services.notes')} multiline rows={2} />
          {billError && (
            <p role="alert" className="text-xs text-error">
              {billError}
            </p>
          )}
          <button
            type="submit"
            disabled={billPending || !selectedServiceId}
            className="inline-flex items-center rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('services.createBill')}
          </button>
        </form>
      </section>
    </div>
  );
}
