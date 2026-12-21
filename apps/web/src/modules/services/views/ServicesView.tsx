import { useForm, useStore } from '@tanstack/react-form';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ModuleSkeleton } from '@/core/components/ModuleSkeleton';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { useBranches } from '@/modules/inventory/hooks/useBranches';
import { applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions } from '@/shared/lib/currency';
import {
  billFormSchema,
  serviceFormSchema,
  type BillFormValues,
  type ServiceFormValues,
} from '@/shared/validation/services';

import { BillsButton, NewBillButton, NewServiceButton } from '../components/NavigationButtons';
import { ServiceCatalogTable } from '../components/ServiceCatalogTable';
import { ServiceForms } from '../components/ServiceForms';
import { useCreateBill, useCreateService, useServices } from '../hooks/useServices';

const serviceDefaultsFor = (baseCurrency: string): ServiceFormValues => ({
  name: '',
  currency: baseCurrency,
  periodicity: 'MONTHLY',
  defaultAmount: undefined,
  branchId: '',
});

const billDefaultsFor = (baseCurrency: string): BillFormValues => ({
  serviceId: '',
  period: '',
  amount: 0,
  currency: baseCurrency,
  dueDate: '',
  branchId: '',
  notes: '',
});

const FIELD_CLASS =
  'rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none';

export function ServicesView() {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [serviceError, setServiceError] = useState('');
  const [billError, setBillError] = useState('');
  const focus = searchParams.get('focus');
  const preselectedServiceId = searchParams.get('service') ?? '';

  const servicesQuery = useServices();
  const branchesQuery = useBranches();
  const createService = useCreateService();
  const createBill = useCreateBill();
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const services = useMemo(() => servicesQuery.data ?? [], [servicesQuery.data]);

  const branchOptions = useMemo(
    () => [
      { value: '', label: t('services.companyWide') },
      ...(branchesQuery.data ?? []).map((branch) => ({ value: branch.id, label: branch.name })),
    ],
    [branchesQuery.data, t],
  );

  const serviceForm = useForm({
    defaultValues: serviceDefaultsFor(baseCurrency),
    validators: { onSubmit: serviceFormSchema },
    onSubmit: async ({ value }) => {
      setServiceError('');
      try {
        await createService.mutateAsync({
          name: value.name,
          currency: value.currency,
          periodicity: value.periodicity,
          defaultAmount: value.defaultAmount,
          branchId: value.branchId || undefined,
        });
        serviceForm.reset(serviceDefaultsFor(baseCurrency));
      } catch (error) {
        const result = applyServerErrors(serviceForm, error);
        setServiceError(resolveServerErrorMessage(result, t('services.createServiceError')));
      }
    },
  });

  const billForm = useForm({
    defaultValues: billDefaultsFor(baseCurrency),
    validators: { onSubmit: billFormSchema },
    onSubmit: async ({ value }) => {
      setBillError('');
      try {
        await createBill.mutateAsync({
          serviceId: value.serviceId,
          period: value.period,
          amount: value.amount,
          currency: value.currency,
          dueDate: value.dueDate || undefined,
          branchId: value.branchId || undefined,
          notes: value.notes,
        });
        billForm.reset({
          ...billDefaultsFor(baseCurrency),
          serviceId: value.serviceId,
          currency: value.currency,
          branchId: value.branchId,
        });
      } catch (error) {
        const result = applyServerErrors(billForm, error);
        setBillError(resolveServerErrorMessage(result, t('services.createBillError')));
      }
    },
  });

  const selectedServiceId = useStore(billForm.store, (state) => state.values.serviceId);

  useEffect(() => {
    if (!preselectedServiceId || selectedServiceId === preselectedServiceId) return;
    const service = services.find((item) => item.id === preselectedServiceId);
    if (!service) return;
    billForm.setFieldValue('serviceId', service.id);
    billForm.setFieldValue('currency', service.currency);
    billForm.setFieldValue('branchId', service.branchId ?? '');
  }, [preselectedServiceId, selectedServiceId, services, billForm]);

  const filteredServices = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase(locale || undefined);
    if (!normalized) return services;
    return services.filter((service) =>
      service.name.toLocaleLowerCase(locale || undefined).includes(normalized),
    );
  }, [services, search, locale]);

  if (servicesQuery.isPending && services.length === 0) {
    return <ModuleSkeleton moduleName={t('services.catalog')} />;
  }

  if (servicesQuery.isError && services.length === 0) {
    return (
      <div className="p-6">
        <ReadErrorAlert
          error={servicesQuery.error}
          onRetry={() => void servicesQuery.refetch()}
          retrying={servicesQuery.isFetching}
        />
      </div>
    );
  }

  return (
    <ListPage
      title={t('services.catalog')}
      subtitle={t('services.catalogHint')}
      onRefresh={() => void servicesQuery.refetch()}
      refreshing={servicesQuery.isFetching}
      contentPadding={false}
      contentClassName="gap-4 overflow-y-auto p-6"
      actions={
        <>
          <BillsButton />
          <NewBillButton />
          <NewServiceButton />
        </>
      }
      toolbar={
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-6 py-2">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('services.searchService')}
            aria-label={t('services.searchService')}
            className={`${FIELD_CLASS} w-full sm:w-64`}
          />
          <span className="ml-auto text-[11px] text-text-secondary">
            {filteredServices.length} {t('services.service').toLowerCase()}
          </span>
        </div>
      }
    >
      {servicesQuery.isError && (
        <ReadErrorAlert
          error={servicesQuery.error}
          onRetry={() => void servicesQuery.refetch()}
          retrying={servicesQuery.isFetching}
          className="shrink-0"
        />
      )}
      <ServiceCatalogTable services={filteredServices} locale={locale} />
      <ServiceForms
        serviceForm={serviceForm}
        billForm={billForm}
        services={services}
        branchOptions={branchOptions}
        currencyOptions={currencyOptions}
        serviceError={serviceError}
        billError={billError}
        servicePending={createService.isPending}
        billPending={createBill.isPending}
        selectedServiceId={selectedServiceId}
        focus={focus}
        onServiceSubmit={() => void serviceForm.handleSubmit()}
        onBillSubmit={() => void billForm.handleSubmit()}
      />
    </ListPage>
  );
}
