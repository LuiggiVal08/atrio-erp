import { useDeferredValue, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from '@tanstack/react-form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useClientsPage } from '@/shared/hooks/useClients';
import { useCreateClient } from '@/modules/client-vendor/hooks/useCreateClient';
import { Drawer } from '@heroui/react';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import {
  applyServerErrors, resolveServerErrorMessage,
  clearServerErrors,
  FormAddressInput,
  FormDocumentInput,
  FormInput,
  FormPhoneInput,
} from '@/shared/form';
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
  const { data: clientPage, isLoading, refetch, isFetching } = useClientsPage(deferredSearch || undefined, page, pageSize);
  const clients = clientPage?.data ?? [];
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

  const rows: ClientRow[] = clients.map((c: any) => ({
    id: c.id,
    legalName: c.legalName,
    documentId: c.documentId,
    email: c.email ?? '',
    phone: c.phone ?? '',
  }));

  const columns: GridColumn<ClientRow>[] = [
    { key: 'legalName', label: t('clients.legalName'), sortable: true },
    { key: 'documentId', label: t('clients.documentId'), width: 160 },
    { key: 'email', label: 'Email', width: 200 },
    { key: 'phone', label: 'Phone', width: 140 },
  ];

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
        <FormInput form={form} name="firstName" label={t('clients.firstName')} onValueChange={autofillLegalName} />
        <FormInput form={form} name="middleName" label={t('clients.middleName')} onValueChange={autofillLegalName} />
        <FormInput form={form} name="lastName" label={t('clients.lastName')} onValueChange={autofillLegalName} />
        <FormInput form={form} name="secondLastName" label={t('clients.secondLastName')} onValueChange={autofillLegalName} />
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
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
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
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        }
        actions={
          <>
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none"
            />
            <button
              onClick={openForm}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              + {t('common.create')}
            </button>
          </>
        }
      >
        <VirtualGrid
          data={rows}
          columns={columns}
          loading={isLoading}
          emptyMessage={t('common.noResults')}
          onRowClick={(row) => navigate(`/clients/${row.id}`)}
        />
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
