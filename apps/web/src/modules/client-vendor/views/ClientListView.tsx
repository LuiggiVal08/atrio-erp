import { Drawer } from '@heroui/react';
import { useForm } from '@tanstack/react-form';
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { useCreateClient } from '@/modules/client-vendor/hooks/useCreateClient';
import {
  applyServerErrors,
  resolveServerErrorMessage,
  clearServerErrors,
  FormAddressInput,
  FormDocumentInput,
  FormInput,
  FormPhoneInput,
} from '@/shared/form';
import { useClientsPage } from '@/shared/hooks/useClients';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { clientFormSchema, type ClientFormValues } from '@/shared/validation/client';

interface ClientRow {
  id: string;
  legalName: string;
  documentId: string;
  email: string;
  phone: string;
}

const defaultValues: ClientFormValues = {
  legalName: '',
  firstName: '',
  middleName: '',
  lastName: '',
  secondLastName: '',
  identificationType: '',
  documentId: '',
  email: '',
  phone: '',
  address: {
    country: 'VE',
    state: '',
    city: '',
    stateCode: undefined,
    cityId: undefined,
    addressLine: '',
    reference: '',
    postalCode: '',
    latitude: undefined,
    longitude: undefined,
  },
};

export function ClientListView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [showForm, setShowForm] = useState(false);
  const [serverError, setServerError] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const {
    data: clientPage,
    isLoading,
    refetch,
    isFetching,
  } = useClientsPage(deferredSearch || undefined, page, pageSize);
  const clients = useMemo(() => clientPage?.data ?? [], [clientPage?.data]);
  const total = clientPage?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const createClient = useCreateClient();

  const legalNameEditedManually = useRef(false);
  const lastAutofilledLegalName = useRef('');

  const form = useForm({
    defaultValues,
    validators: { onSubmit: clientFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        await createClient.mutateAsync({
          documentId: value.documentId.trim(),
          identificationType: value.identificationType || undefined,
          legalName: value.legalName.trim(),
          firstName: value.firstName.trim() || undefined,
          middleName: value.middleName.trim() || undefined,
          lastName: value.lastName.trim() || undefined,
          secondLastName: value.secondLastName.trim() || undefined,
          taxId: value.documentId.trim(),
          email: value.email.trim() || undefined,
          phone: value.phone || undefined,
          addressId: undefined,
          address: value.address.addressLine.trim()
            ? {
                country: value.address.country,
                state: value.address.state,
                city: value.address.city,
                stateCode: value.address.stateCode || undefined,
                cityId: value.address.cityId || undefined,
                addressLine: value.address.addressLine.trim(),
                reference: value.address.reference.trim() || undefined,
                postalCode: value.address.postalCode.trim() || undefined,
                latitude: value.address.latitude,
                longitude: value.address.longitude,
              }
            : undefined,
        });
        form.reset();
        legalNameEditedManually.current = false;
        lastAutofilledLegalName.current = '';
        setShowForm(false);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const autofillLegalName = () => {
    if (legalNameEditedManually.current) return;
    const values = form.state.values;
    const fullName = [values.firstName, values.middleName, values.lastName, values.secondLastName]
      .map((name) => name.trim())
      .filter(Boolean)
      .join(' ');
    if (values.legalName.trim() && values.legalName !== lastAutofilledLegalName.current) {
      legalNameEditedManually.current = true;
      return;
    }
    if (values.legalName !== fullName) {
      lastAutofilledLegalName.current = fullName;
      form.setFieldValue('legalName', fullName);
    }
  };

  const handleLegalNameChange = (value: string) => {
    if (!value.trim()) {
      legalNameEditedManually.current = false;
      lastAutofilledLegalName.current = '';
    } else if (value !== lastAutofilledLegalName.current) {
      legalNameEditedManually.current = true;
    }
  };

  const openForm = () => {
    clearServerErrors(form);
    setServerError('');
    legalNameEditedManually.current = false;
    lastAutofilledLegalName.current = '';
    setShowForm(true);
  };

  const [sortColumn, setSortColumn] = useState<keyof ClientRow | null>('legalName');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const rows: ClientRow[] = useMemo(() => {
    const base = clients.map((c: any) => ({
      id: c.id,
      legalName: c.legalName,
      documentId: c.documentId,
      email: c.email ?? '',
      phone: c.phone ?? '',
    }));
    if (!sortColumn) return base;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => dir * compareSortValues(a[sortColumn], b[sortColumn]));
  }, [clients, sortColumn, sortDirection]);

  const toggleSort = (key: keyof ClientRow) => {
    if (sortColumn === key) setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortColumn(key);
      setSortDirection('asc');
    }
  };

  const SortIcon = ({ col }: { col: keyof ClientRow }) => {
    if (sortColumn !== col)
      return <ChevronsUpDown size={12} className="text-text-secondary" aria-hidden="true" />;
    return sortDirection === 'asc' ? (
      <ChevronUp size={12} className="text-accent" aria-hidden="true" />
    ) : (
      <ChevronDown size={12} className="text-accent" aria-hidden="true" />
    );
  };

  const clientFields = (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-4">
        <FormInput
          form={form}
          name="legalName"
          label={t('clients.legalName')}
          required
          className="col-span-2"
          onValueChange={handleLegalNameChange}
        />
        <FormInput
          form={form}
          name="firstName"
          label={t('clients.firstName')}
          onValueChange={autofillLegalName}
        />
        <FormInput
          form={form}
          name="middleName"
          label={t('clients.middleName')}
          onValueChange={autofillLegalName}
        />
        <FormInput
          form={form}
          name="lastName"
          label={t('clients.lastName')}
          onValueChange={autofillLegalName}
        />
        <FormInput
          form={form}
          name="secondLastName"
          label={t('clients.secondLastName')}
          onValueChange={autofillLegalName}
        />
        <FormDocumentInput
          form={form}
          name="documentId"
          identificationTypeName="identificationType"
          label={t('clients.documentId')}
          className="col-span-2"
          required
        />
        <FormInput form={form} name="email" label="Email" type="email" />
        <FormPhoneInput form={form} name="phone" label={t('crm.ficha.phone')} defaultCountry="VE" />
        <FormAddressInput
          form={form}
          name="address"
          label={t('crm.ficha.address')}
          className="col-span-2"
        />
      </div>
    </div>
  );

  const clientActions = (
    <div className="flex justify-end gap-3">
      <button
        onClick={() => setShowForm(false)}
        className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
      >
        {t('common.cancel')}
      </button>
      <button
        onClick={() => void form.handleSubmit()}
        disabled={createClient.isPending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
      >
        {t('common.save')}
      </button>
    </div>
  );

  return (
    <>
      <ListPage
        title={t('clients.title')}
        subtitle={t('clients.subtitle')}
        onRefresh={refetch}
        refreshing={isFetching}
        pagination={
          <ListPagination
            page={page}
            pageSize={pageSize}
            total={total}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        }
        actions={
          <>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none"
            />
            <button
              onClick={openForm}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
            >
              + {t('common.create')}
            </button>
          </>
        }
      >
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-semibold text-text-secondary">
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'legalName'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('legalName')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('clients.legalName')}</span>
                    <SortIcon col="legalName" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'documentId'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('documentId')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>{t('clients.documentId')}</span>
                    <SortIcon col="documentId" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'email'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('email')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>Email</span>
                    <SortIcon col="email" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'phone'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('phone')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>Phone</span>
                    <SortIcon col="phone" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-border last:border-b-0">
                    {Array.from({ length: 4 }).map((__, j) => (
                      <td key={j} className="px-4 py-3" aria-hidden="true">
                        <div className="h-4 animate-pulse rounded bg-surface-hover" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-text-secondary">
                    {t('common.noResults')}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="max-w-[16rem] px-4 py-3">
                      <button
                        type="button"
                        aria-label={row.legalName}
                        className="flex min-w-0 items-center gap-2 text-left"
                        onClick={() => navigate(`/clients/${row.id}`)}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-bold text-accent">
                          {(row.legalName || '?').charAt(0).toUpperCase()}
                        </span>
                        <span className="truncate text-text-primary" title={row.legalName}>
                          {row.legalName}
                        </span>
                      </button>
                    </td>
                    <td className="max-w-[10rem] px-4 py-3 font-mono text-xs text-text-secondary">
                      <span className="block truncate" title={row.documentId}>
                        {row.documentId || '—'}
                      </span>
                    </td>
                    <td className="max-w-[14rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate" title={row.email}>
                        {row.email || '—'}
                      </span>
                    </td>
                    <td className="max-w-[10rem] px-4 py-3 font-mono text-xs tabular-nums text-text-secondary">
                      <span className="block truncate" title={row.phone}>
                        {row.phone || '—'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </ListPage>
      <Drawer.Root isOpen={showForm} onOpenChange={setShowForm}>
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[480px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('clients.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  ✕
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                {clientFields}
                {serverError && (
                  <p role="alert" className="mt-2 text-xs text-error">
                    {serverError}
                  </p>
                )}
              </Drawer.Body>
              <Drawer.Footer className="shrink-0 border-t border-border px-6 py-4">
                {clientActions}
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}
