import { Switch } from '@heroui/react';
import {
  Drawer,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownPopover,
  DropdownTrigger,
} from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  CreditCard,
  Download,
  Filter,
  MoreVertical,
  Wallet,
} from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { StatusPill } from '@/core/components/StatusPill';
import { useCreateVendor } from '@/modules/client-vendor/hooks/useCreateVendor';
import { useBrands } from '@/modules/inventory/hooks/useBrands';
import {
  usePurchaseInvoices,
  type PurchaseInvoice,
} from '@/modules/purchases/hooks/usePurchaseInvoices';
import {
  applyServerErrors,
  clearServerErrors,
  FormAddressInput,
  FormField,
  FormDocumentInput,
  FormInput,
  FormMultiSelect,
  FormPhoneInput,
  FormSelect,
} from '@/shared/form';
import { useCategories } from '@/shared/hooks/useCategories';
import { useClients, type Client } from '@/shared/hooks/useClients';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useVendors, useVendorsPage } from '@/shared/hooks/useVendors';
import { getCurrencyOptions } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import {
  VENDOR_EMAIL_ERROR_MESSAGE,
  vendorFormSchema,
  type VendorFormValues,
} from '@/shared/validation/vendor';

interface VendorRow {
  id: string;
  legalName: string;
  commercialName: string;
  documentId: string;
  email: string;
  phone: string;
  isActive: boolean;
  conditions: string;
  orderCount: number;
  debt: number;
  debtCurrency: string;
}

const defaultValues: VendorFormValues = {
  legalName: '',
  documentId: '',
  identificationType: '',
  ownerIdentificationType: '',
  ownerIdentificationNumber: '',
  firstName: '',
  middleName: '',
  lastName: '',
  secondLastName: '',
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
  commercialName: '',
  website: '',
  notes: '',
  paymentTerms: '',
  categoryIds: [],
  brandIds: [],
  defaultCurrency: '',
  taxRegime: '',
  deliveryDays: undefined,
};

const CONTACT_ROLES = ['Ventas', 'Administración', 'Logística', 'Otro'] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_ERROR_MESSAGE = VENDOR_EMAIL_ERROR_MESSAGE;

interface ContactForm {
  key: string;
  role: string;
  fullName: string;
  email: string;
  phone: string;
  isPrimary: boolean;
}

const newContact = (role = 'Ventas', isPrimary = false): ContactForm => ({
  key:
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`,
  role,
  fullName: '',
  email: '',
  phone: '',
  isPrimary,
});

const inputClass =
  'w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none placeholder:text-text-secondary';

const sectionHeaderClass = 'mb-4 border-b border-border pb-2';
const sectionTitleClass = 'text-sm font-semibold text-text-primary';
const sectionHintClass = 'mt-0.5 text-xs text-text-secondary';

export function VendorListView() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [showForm, setShowForm] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const {
    data: vendorPage,
    isLoading,
    refetch,
    isFetching,
  } = useVendorsPage(deferredSearch || undefined, page, pageSize);
  const { data: allVendors, isPending: metricsPending } = useVendors();
  const { data: allClients = [] } = useClients();
  const vendors = useMemo(() => vendorPage?.data ?? [], [vendorPage?.data]);
  const total = vendorPage?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const metrics = useMemo(() => {
    const list = allVendors ?? [];
    const active = list.filter((vendor) => vendor.isActive !== false).length;
    return { total: list.length, active, inactive: list.length - active };
  }, [allVendors]);
  const activeRate = metrics.total > 0 ? Math.round((metrics.active / metrics.total) * 100) : 0;
  const inactiveRate = metrics.total > 0 ? 100 - activeRate : 0;
  const paymentConditions = useMemo(
    () => summarizePaymentConditions(allVendors ?? []),
    [allVendors],
  );
  const purchaseInvoicesQuery = usePurchaseInvoices();
  const payableSummary = useMemo(
    () => summarizePayable(purchaseInvoicesQuery.data ?? []),
    [purchaseInvoicesQuery.data],
  );
  const distribution = useMemo(
    () => [
      { name: t('vendors.metricsActive'), value: metrics.active, color: 'var(--status-success)' },
      { name: t('vendors.metricsInactive'), value: metrics.inactive, color: 'var(--status-error)' },
    ],
    [metrics.active, metrics.inactive, t],
  );
  const hasMetrics = metrics.total > 0;
  const chartData = useMemo(
    () =>
      hasMetrics ? distribution : [{ name: 'empty', value: 1, color: 'var(--bg-surface-hover)' }],
    [distribution, hasMetrics],
  );
  const { data: categories } = useCategories();
  const { data: brands } = useBrands();
  const createVendor = useCreateVendor();

  const [serverError, setServerError] = useState('');
  const [contacts, setContacts] = useState<ContactForm[]>([]);
  const [ownerIsPrimaryContact, setOwnerIsPrimaryContact] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const form = useForm({
    defaultValues,
    validators: { onSubmit: vendorFormSchema },
    onSubmitInvalid: () => setSubmitAttempted(true),
    onSubmit: async ({ value }) => {
      setSubmitAttempted(true);
      setServerError('');
      if (contactEmailInvalid.size > 0) return;

      try {
        await createVendor.mutateAsync({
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
          contactIdentificationType: value.ownerIdentificationType || undefined,
          contactIdentificationNumber: value.ownerIdentificationNumber.trim() || undefined,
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
          ownerIsPrimary: ownerIsEffectivePrimary || undefined,
          commercialName: value.commercialName.trim() || undefined,
          website: value.website.trim() || undefined,
          metadataNotes: value.notes.trim() || undefined,
          paymentTerms: value.paymentTerms || undefined,
          deliveryDays: value.deliveryDays,
          categoryIds: value.categoryIds.length ? value.categoryIds : undefined,
          brandIds: value.brandIds.length ? value.brandIds : undefined,
          defaultCurrency: value.defaultCurrency || undefined,
          taxRegime: value.taxRegime || undefined,
          contacts: contacts
            .filter((contact) => contact.fullName.trim())
            .map((contact) => ({
              fullName: contact.fullName.trim(),
              position: contact.role || undefined,
              email: contact.email.trim() || undefined,
              phone: contact.phone || undefined,
              isPrimary: ownerIsEffectivePrimary ? false : contact.isPrimary,
            })),
        });
        form.reset();
        setContacts([]);
        setOwnerIsPrimaryContact(false);
        setSubmitAttempted(false);
        setShowForm(false);
      } catch (error) {
        const { applied, unmapped } = applyServerErrors(form, error);
        const translated = unmapped
          .join(' ')
          .replace(/email must be an email/g, 'El correo no es válido');
        setServerError(translated || (applied.length > 0 ? '' : t('common.saveUnconfirmed')));
      }
    },
  });

  const hasOwnerData = useStore(form.store, (state) =>
    Boolean(
      state.values.firstName.trim() ||
      state.values.middleName.trim() ||
      state.values.lastName.trim() ||
      state.values.secondLastName.trim() ||
      state.values.email.trim() ||
      state.values.phone ||
      state.values.ownerIdentificationNumber.trim(),
    ),
  );
  const contactEmailInvalid = new Map(
    contacts
      .filter(
        (contact) =>
          contact.fullName.trim() &&
          contact.email.trim() !== '' &&
          !EMAIL_PATTERN.test(contact.email.trim()),
      )
      .map((contact) => [contact.key, EMAIL_ERROR_MESSAGE]),
  );
  const ownerIsEffectivePrimary = hasOwnerData && (ownerIsPrimaryContact || contacts.length === 0);

  const setOwnerPrimary = (checked: boolean) => {
    setOwnerIsPrimaryContact(checked);
    setContacts((prev) => {
      if (checked) return prev.map((c) => ({ ...c, isPrimary: false }));
      if (prev.length && !prev.some((c) => c.isPrimary)) {
        return prev.map((c, index) => ({ ...c, isPrimary: index === 0 }));
      }
      return prev;
    });
  };

  const updateContact = (key: string, patch: Partial<ContactForm>) => {
    setContacts((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  };

  const addContact = () =>
    setContacts((prev) => {
      const isPrimary = !ownerIsPrimaryContact && !prev.some((c) => c.isPrimary);
      return [...prev, newContact('Ventas', isPrimary)];
    });

  const removeContact = (key: string) => {
    setContacts((prev) => {
      const next = prev.filter((c) => c.key !== key);
      if (next.length && !ownerIsPrimaryContact && !next.some((c) => c.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  };

  const setPrimaryContact = (key: string) => {
    setOwnerIsPrimaryContact(false);
    setContacts((prev) => prev.map((c) => ({ ...c, isPrimary: c.key === key })));
  };

  const [sortColumn, setSortColumn] = useState<keyof VendorRow | null>('legalName');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const rows: VendorRow[] = useMemo(() => {
    const invoices = purchaseInvoicesQuery.data ?? [];
    const base = vendors.map((v: any) => {
      const payable = summarizePayable(invoices.filter((invoice) => invoice.vendorId === v.id));
      return {
        id: v.id,
        legalName: v.legalName,
        commercialName: v.commercialName ?? '',
        documentId: v.documentId ?? v.taxId ?? '',
        email: v.email ?? '',
        phone: v.phone ?? '',
        isActive: v.isActive !== false,
        conditions: vendorPaymentCondition(v.paymentTerms),
        orderCount: payable.activeOrders,
        debt: payable.total,
        debtCurrency: payable.currency,
      };
    });
    if (!sortColumn) return base;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => dir * compareSortValues(a[sortColumn], b[sortColumn]));
  }, [vendors, purchaseInvoicesQuery.data, sortColumn, sortDirection]);

  const filteredRows =
    statusFilter === 'all'
      ? rows
      : rows.filter((row) => row.isActive === (statusFilter === 'active'));

  const toggleSort = (key: keyof VendorRow) => {
    if (sortColumn === key) setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortColumn(key);
      setSortDirection('asc');
    }
  };

  const SortIcon = ({ col }: { col: keyof VendorRow }) => {
    if (sortColumn !== col)
      return <ChevronsUpDown size={12} className="text-text-secondary" aria-hidden="true" />;
    return sortDirection === 'asc' ? (
      <ChevronUp size={12} className="text-accent" aria-hidden="true" />
    ) : (
      <ChevronDown size={12} className="text-accent" aria-hidden="true" />
    );
  };

  const vendorFields = (
    <div className="space-y-8">
      <section aria-labelledby="vendor-company-heading">
        <div className={sectionHeaderClass}>
          <h3 id="vendor-company-heading" className={sectionTitleClass}>
            Datos de la empresa
          </h3>
          <p className={sectionHintClass}>Identidad fiscal y ubicación del proveedor.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            form={form}
            name="legalName"
            label="Razón Social"
            required
            className="sm:col-span-2"
          />
          <FormInput
            form={form}
            name="commercialName"
            label="Nombre comercial"
            className="sm:col-span-2"
          />
          <FormDocumentInput
            form={form}
            name="documentId"
            identificationTypeName="identificationType"
            label="RIF / NIT"
            allowedGroups={['RIF']}
            className="sm:col-span-2"
            required
          />
          <FormAddressInput
            form={form}
            name="address"
            label="Dirección fiscal"
            className="sm:col-span-2"
          />
        </div>
      </section>

      <section aria-labelledby="vendor-owner-heading">
        <div className={sectionHeaderClass}>
          <h3 id="vendor-owner-heading" className={sectionTitleClass}>
            Datos del dueño
          </h3>
          <p className={sectionHintClass}>
            Se guarda como un contacto con rol Dueño, aunque el responsable diario sea un empleado.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput form={form} name="firstName" label="Primer Nombre" />
          <FormInput form={form} name="middleName" label="Otros Nombres" />
          <FormInput form={form} name="lastName" label="Primer Apellido" />
          <FormInput form={form} name="secondLastName" label="Segundo Apellido" />
          <FormDocumentInput
            form={form}
            name="ownerIdentificationNumber"
            identificationTypeName="ownerIdentificationType"
            label="Cédula / Pasaporte"
            allowedGroups={['CI', 'PAS', 'CE', 'TI']}
            className="sm:col-span-2"
          />
          <div>
            <FormInput form={form} name="email" label="Email del dueño" type="email" />
            <p className="mt-1 text-[11px] text-text-secondary">
              Opcional. Ej. ventas@proveedor.com
            </p>
          </div>
          <FormPhoneInput form={form} name="phone" label="Teléfono del dueño" defaultCountry="VE" />
          <div className="border-t border-border pt-3 sm:col-span-2">
            <Switch
              isSelected={ownerIsEffectivePrimary}
              isDisabled={!hasOwnerData || contacts.length === 0}
              onChange={setOwnerPrimary}
              className="w-full"
            >
              <Switch.Content className="flex cursor-pointer items-start gap-2">
                <Switch.Control className="mt-0.5">
                  <Switch.Thumb />
                </Switch.Control>
                <span>
                  <span className="block text-xs font-medium text-text-primary">
                    ¿El dueño es el contacto principal?
                  </span>
                  <span className="mt-0.5 block text-[11px] text-text-secondary">
                    {!hasOwnerData
                      ? 'Completa los datos del dueño para marcarlo como principal.'
                      : contacts.length === 0
                        ? 'Es el único contacto del proveedor, por eso queda como principal.'
                        : ownerIsEffectivePrimary
                          ? 'Desmárcalo si el contacto principal es un responsable de la lista.'
                          : 'El responsable marcado abajo será el contacto principal.'}
                  </span>
                </span>
              </Switch.Content>
            </Switch>
          </div>
        </div>
      </section>

      <section aria-labelledby="vendor-commercial-heading">
        <div className={sectionHeaderClass}>
          <h3 id="vendor-commercial-heading" className={sectionTitleClass}>
            Configuración Comercial
          </h3>
          <p className={sectionHintClass}>Condiciones de compra y datos de catálogo.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormSelect
            form={form}
            name="paymentTerms"
            label="Términos de Pago"
            placeholder="Seleccionar..."
            options={[
              { value: 'contado', label: 'Contado' },
              { value: 'credito-7', label: 'Crédito 7 días' },
              { value: 'credito-15', label: 'Crédito 15 días' },
              { value: 'credito-30', label: 'Crédito 30 días' },
            ]}
          />
          <FormInput
            form={form}
            name="deliveryDays"
            label="Días para entrega"
            type="number"
            min={0}
            placeholder="Ej. 5"
          />
          <div className="sm:col-span-2">
            <FormMultiSelect
              form={form}
              name="categoryIds"
              label="Categorías de producto"
              options={(categories ?? []).map((c: any) => ({ id: c.id, label: c.name }))}
              placeholder="Seleccionar categorías..."
              searchPlaceholder="Buscar categorías..."
              emptyMessage="No hay categorías"
            />
            <p className="mt-1 text-[11px] text-text-secondary">
              Un proveedor puede abastecer varias categorías.
            </p>
          </div>
          <div className="sm:col-span-2">
            <FormMultiSelect
              form={form}
              name="brandIds"
              label="Marcas que distribuye"
              options={(brands ?? []).map((brand) => ({ id: brand.id, label: brand.name }))}
              placeholder="Seleccionar marcas..."
              searchPlaceholder="Buscar marcas..."
              emptyMessage="No hay marcas"
            />
            <p className="mt-1 text-[11px] text-text-secondary">
              Marcas que este proveedor puede abastecer.
            </p>
          </div>
          <FormSelect
            form={form}
            name="defaultCurrency"
            label="Moneda por defecto"
            placeholder="Seleccionar..."
            options={currencyOptions}
          />
          <FormSelect
            form={form}
            name="taxRegime"
            label="Régimen fiscal"
            placeholder="Seleccionar..."
            options={[
              { value: 'FORMAL', label: 'Formal' },
              { value: 'ORDINARY', label: 'Ordinario' },
              { value: 'SPECIAL', label: 'Especial' },
              { value: 'PUBLIC', label: 'Público' },
            ]}
          />
          <FormInput
            form={form}
            name="website"
            label="Sitio web"
            type="url"
            placeholder="https://"
          />
          <FormInput
            form={form}
            name="notes"
            label="Notas"
            multiline
            rows={2}
            className="sm:col-span-2"
          />
        </div>
      </section>

      <section aria-labelledby="vendor-contacts-heading">
        <div className={`${sectionHeaderClass} flex flex-wrap items-end justify-between gap-3`}>
          <div>
            <h3 id="vendor-contacts-heading" className={sectionTitleClass}>
              Contactos del proveedor
            </h3>
            <p className={sectionHintClass}>
              Responsables diarios de ventas, administración o logística.
            </p>
          </div>
          <button
            type="button"
            onClick={addContact}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
          >
            + Agregar contacto
          </button>
        </div>
        {ownerIsEffectivePrimary && contacts.length > 0 && (
          <p className="mb-3 text-[11px] text-text-secondary">
            El dueño es el contacto principal. Desmárcalo en «Datos del dueño» para elegir un
            responsable.
          </p>
        )}
        {contacts.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-text-secondary">
            Aún no hay contactos. Agrega al menos uno para saber con quién coordinar los pedidos.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {contacts.map((contact) => {
              const contactEmailError = submitAttempted
                ? contactEmailInvalid.get(contact.key)
                : undefined;
              return (
                <li key={contact.key} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  <FormField label="Rol / Puesto" htmlFor={`contact-role-${contact.key}`}>
                    <select
                      id={`contact-role-${contact.key}`}
                      value={contact.role}
                      onChange={(e) => updateContact(contact.key, { role: e.target.value })}
                      className={inputClass}
                    >
                      {CONTACT_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Nombre completo" htmlFor={`contact-name-${contact.key}`}>
                    <input
                      id={`contact-name-${contact.key}`}
                      type="text"
                      value={contact.fullName}
                      onChange={(e) => updateContact(contact.key, { fullName: e.target.value })}
                      className={inputClass}
                    />
                  </FormField>
                  <FormField
                    label="Email"
                    htmlFor={`contact-email-${contact.key}`}
                    errors={contactEmailError ? [contactEmailError] : undefined}
                  >
                    <input
                      id={`contact-email-${contact.key}`}
                      type="email"
                      value={contact.email}
                      onChange={(e) => updateContact(contact.key, { email: e.target.value })}
                      aria-invalid={Boolean(contactEmailError)}
                      aria-describedby={
                        contactEmailError ? `contact-email-${contact.key}-error` : undefined
                      }
                      className={inputClass}
                    />
                  </FormField>
                  <FormField label="Teléfono" htmlFor={`contact-phone-${contact.key}`}>
                    <input
                      id={`contact-phone-${contact.key}`}
                      type="tel"
                      value={contact.phone}
                      onChange={(e) => updateContact(contact.key, { phone: e.target.value })}
                      className={inputClass}
                    />
                  </FormField>
                  <div className="flex items-center justify-between sm:col-span-2">
                    <label
                      className={
                        ownerIsEffectivePrimary
                          ? 'flex cursor-not-allowed items-center gap-2 text-xs text-text-secondary/60'
                          : 'flex items-center gap-2 text-xs text-text-secondary'
                      }
                    >
                      <input
                        type="radio"
                        name="primary-contact"
                        checked={!ownerIsEffectivePrimary && contact.isPrimary}
                        disabled={ownerIsEffectivePrimary}
                        onChange={() => setPrimaryContact(contact.key)}
                      />
                      Contacto principal
                    </label>
                    <button
                      type="button"
                      onClick={() => removeContact(contact.key)}
                      className="text-xs text-text-secondary hover:text-error"
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {serverError && (
        <p role="alert" className="text-sm text-error">
          {serverError}
        </p>
      )}
    </div>
  );

  const vendorActions = (
    <div className="flex justify-end gap-3">
      <button
        onClick={() => setShowForm(false)}
        className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
      >
        {t('common.cancel')}
      </button>
      <button
        onClick={() => void form.handleSubmit()}
        disabled={createVendor.isPending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
      >
        {t('common.save')}
      </button>
    </div>
  );

  return (
    <>
      <ListPage
        title={t('vendors.title')}
        subtitle={t('vendors.subtitle')}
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
              placeholder={t('vendors.searchPlaceholder')}
              aria-label={t('vendors.searchPlaceholder')}
              className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none sm:w-56"
            />
            <button
              type="button"
              onClick={() => setShowFilters((value) => !value)}
              aria-expanded={showFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            >
              <Filter size={13} aria-hidden="true" />
              Filtros
            </button>
            {!isLoading && (
              <span className="text-xs text-text-secondary">
                {t('vendors.count').replace('{count}', String(total))}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                clearServerErrors(form);
                setServerError('');
                setShowForm(true);
              }}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
            >
              {t('vendors.create')}
            </button>
            <button
              type="button"
              onClick={() => downloadClientsCsv(allClients)}
              aria-label="Descargar CSV"
              title="Descargar listado de clientes en CSV"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            >
              <Download size={13} aria-hidden="true" />
              Descargar CSV
            </button>
            <Dropdown>
              <DropdownTrigger
                aria-label="Más opciones"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              >
                <MoreVertical size={14} aria-hidden="true" />
              </DropdownTrigger>
              <DropdownPopover
                placement="bottom end"
                className="border border-border bg-overlay text-text-primary"
              >
                <DropdownMenu
                  aria-label="Más opciones"
                  onAction={(key) => {
                    if (key === 'refresh') void refetch();
                    if (key === 'export-csv') downloadClientsCsv(allClients);
                    if (key === 'create-vendor') {
                      clearServerErrors(form);
                      setServerError('');
                      setShowForm(true);
                    }
                  }}
                >
                  <DropdownItem id="refresh" key="refresh" textValue="Recargar">
                    Recargar
                  </DropdownItem>
                  <DropdownItem id="export-csv" key="export-csv" textValue="Descargar CSV">
                    Descargar CSV
                  </DropdownItem>
                  <DropdownItem
                    id="create-vendor"
                    key="create-vendor"
                    textValue="Registrar proveedor"
                  >
                    Registrar proveedor
                  </DropdownItem>
                </DropdownMenu>
              </DropdownPopover>
            </Dropdown>
          </>
        }
      >
        {showFilters && (
          <div className="mb-[16px] flex shrink-0 flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4">
            <label className="min-w-[12rem] text-xs font-medium text-text-secondary">
              Estado
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as 'all' | 'active' | 'inactive')
                }
                className="mt-1 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
              >
                <option value="all">Todos</option>
                <option value="active">Activos</option>
                <option value="inactive">Inactivos</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="rounded-lg border border-border px-3 py-2 text-xs text-text-secondary hover:bg-surface-hover"
            >
              Limpiar
            </button>
          </div>
        )}
        <div className="mb-[16px] grid shrink-0 grid-cols-1 gap-[16px] sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label={t('vendors.metricsTotal')}
            value={metrics.total}
            loading={metricsPending}
            icon={Building2}
            tone="secondary"
            featuredHint={`${activeRate}% ${t('vendors.metricsActive').toLowerCase()}`}
          />
          <div className="flex min-h-[132px] flex-col rounded-[12px] border border-accent-secondary/40 bg-accent-secondary-alpha p-[16px] ring-1 ring-accent-secondary/20 shadow-[0_0_0_1px_var(--accent-secondary-alpha),0_12px_32px_-16px_var(--accent-secondary-glow)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-accent-secondary">
                {t('vendors.metricsDistribution')}
              </p>
              <span className="rounded-md bg-surface/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-accent-secondary">
                {activeRate}%
              </span>
            </div>
            <div className="mt-[12px] flex items-center gap-[12px]">
              <div className="relative h-20 w-20 shrink-0">
                {metricsPending ? (
                  <div className="h-full w-full animate-pulse rounded-full bg-surface-hover" />
                ) : (
                  <>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={28}
                          outerRadius={38}
                          paddingAngle={hasMetrics ? 3 : 0}
                          cornerRadius={4}
                          stroke="var(--bg-surface)"
                          strokeWidth={2}
                          isAnimationActive={false}
                        >
                          {chartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        {hasMetrics && (
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-thin)',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: 'var(--text-primary)',
                            }}
                            formatter={(value, name) => [String(value), String(name)]}
                          />
                        )}
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-sm font-bold tabular-nums text-text-primary">
                        {metrics.total}
                      </span>
                    </div>
                  </>
                )}
              </div>
              <ul className="min-w-0 flex-1 space-y-[8px] text-[11px]">
                <li>
                  <div className="flex min-w-0 items-center gap-1.5 text-text-secondary">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
                    <span className="min-w-0 truncate" title={t('vendors.metricsActive')}>
                      {t('vendors.metricsActive')}
                    </span>
                    <span className="ml-auto tabular-nums text-text-primary">{metrics.active}</span>
                  </div>
                  <div className="mt-1 h-[4px] w-full overflow-hidden rounded-full bg-surface-hover">
                    <div
                      className="h-full rounded-full bg-success"
                      style={{ width: `${activeRate}%` }}
                    />
                  </div>
                </li>
                <li>
                  <div className="flex min-w-0 items-center gap-1.5 text-text-secondary">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-error" aria-hidden="true" />
                    <span className="min-w-0 truncate" title={t('vendors.metricsInactive')}>
                      {t('vendors.metricsInactive')}
                    </span>
                    <span className="ml-auto tabular-nums text-text-primary">
                      {metrics.inactive}
                    </span>
                  </div>
                  <div className="mt-1 h-[4px] w-full overflow-hidden rounded-full bg-surface-hover">
                    <div
                      className="h-full rounded-full bg-error"
                      style={{ width: `${inactiveRate}%` }}
                    />
                  </div>
                </li>
              </ul>
            </div>
          </div>
          <MetricCard
            label="Condiciones de pago"
            subtitle="Días crédito promedio"
            value={paymentConditions.value}
            loading={metricsPending}
            icon={CreditCard}
            tone="secondary"
            featuredHint={paymentConditions.footer}
          />
          <MetricCard
            label="Cuentas por pagar"
            subtitle={`${formatMoney(payableSummary.overdue, payableSummary.currency)} Vencido`}
            value={formatMoney(payableSummary.total, payableSummary.currency)}
            loading={purchaseInvoicesQuery.isPending}
            icon={Wallet}
            tone={payableSummary.overdue > 0 ? 'error' : 'neutral'}
            featuredHint={`Ordenes activas: ${payableSummary.activeOrders} ${payableSummary.activeOrders === 1 ? 'orden' : 'órdenes'}`}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[1100px] text-left text-sm">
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
                    <span>Proveedor</span>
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
                    <span>{t('vendors.documentId')}</span>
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
                    <span>Contacto</span>
                    <SortIcon col="email" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'conditions'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('conditions')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>Condiciones / Plazo</span>
                    <SortIcon col="conditions" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'orderCount'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('orderCount')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>Órdenes / Deuda</span>
                    <SortIcon col="orderCount" />
                  </button>
                </th>
                <th
                  className="px-4 py-3"
                  aria-sort={
                    sortColumn === 'isActive'
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('isActive')}
                    className="inline-flex items-center gap-1 hover:text-text-primary"
                  >
                    <span>Estado</span>
                    <SortIcon col="isActive" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-border last:border-b-0">
                    {Array.from({ length: 6 }).map((__, j) => (
                      <td key={j} className="px-4 py-3" aria-hidden="true">
                        <div className="h-4 animate-pulse rounded bg-surface-hover" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-secondary">
                    {t('common.noResults')}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="max-w-[18rem] px-4 py-3">
                      <button
                        type="button"
                        aria-label={row.legalName}
                        className="flex min-w-0 items-center gap-2 text-left"
                        onClick={() => navigate(`/vendors/${row.id}`)}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-bold text-accent">
                          {(row.legalName || '?').charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-text-primary" title={row.legalName}>
                            {row.legalName}
                          </span>
                          {row.commercialName && (
                            <span
                              className="block truncate text-xs text-text-secondary"
                              title={row.commercialName}
                            >
                              {row.commercialName}
                            </span>
                          )}
                        </span>
                      </button>
                    </td>
                    <td className="max-w-[10rem] px-4 py-3 font-mono text-xs text-text-secondary">
                      <span className="block truncate" title={row.documentId}>
                        {row.documentId || '—'}
                      </span>
                    </td>
                    <td className="max-w-[14rem] px-4 py-3 text-text-secondary">
                      <span className="block truncate text-xs" title={row.email}>
                        {row.email || '—'}
                      </span>
                      <span className="block truncate text-xs tabular-nums" title={row.phone}>
                        {row.phone || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{row.conditions}</td>
                    <td className="px-4 py-3 text-text-secondary">
                      <span className="block text-text-primary">
                        {row.orderCount} {row.orderCount === 1 ? 'orden' : 'órdenes'}
                      </span>
                      <span className="block text-xs tabular-nums">
                        {formatMoney(row.debt, row.debtCurrency)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={row.isActive ? 'success' : 'neutral'} dot>
                        {row.isActive ? t('vendors.metricsActive') : t('vendors.metricsInactive')}
                      </StatusPill>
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
            <Drawer.Dialog className="flex h-full w-full max-w-full flex-col bg-overlay p-0 sm:w-[560px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('vendors.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  ✕
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                {vendorFields}
              </Drawer.Body>
              <Drawer.Footer className="shrink-0 border-t border-border px-6 py-4">
                {vendorActions}
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function triggerCsvDownload(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function buildClientsCsv(rows: Client[]): string {
  const headers = ['Cliente', 'RIF / CI', 'Email', 'Teléfono', 'ID'];
  const records = rows.map((row) => [
    row.legalName,
    row.documentId ?? row.taxId,
    row.email,
    row.phone,
    row.id,
  ]);
  return `\uFEFF${[headers, ...records].map((record) => record.map(csvCell).join(',')).join('\r\n')}`;
}

function downloadClientsCsv(rows: Client[]): void {
  triggerCsvDownload(
    buildClientsCsv(rows),
    `clientes-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

function paymentTermDays(value?: string | null): number | null {
  const normalized = value?.trim().toLowerCase() ?? '';
  if (!normalized) return null;
  if (
    normalized === 'contado' ||
    normalized === 'cash' ||
    normalized === '0' ||
    normalized.includes('contado')
  )
    return 0;

  const match =
    normalized.match(/(?:credito|crédito|credit)[-_\s]*(\d+)/) ??
    normalized.match(/(\d+)\s*(?:días|dias|days)/);
  if (match) return Number(match[1]);
  return null;
}

function summarizePaymentConditions(vendors: Array<{ paymentTerms?: string | null }>) {
  const terms = vendors
    .map((vendor) => vendor.paymentTerms?.trim())
    .filter((value): value is string => Boolean(value));
  const days = vendors
    .map((vendor) => paymentTermDays(vendor.paymentTerms))
    .filter((value): value is number => value !== null);
  const creditDays = days.filter((value) => value > 0);
  const creditCount = creditDays.length;
  const cashCount = days.filter((value) => value === 0).length;

  let value = 'Sin datos';
  if (creditDays.length > 0) {
    const min = Math.min(...creditDays);
    const max = Math.max(...creditDays);
    value = min === max ? `${min} días` : `${min}-${max} días`;
  } else if (cashCount > 0) {
    value = 'Contado';
  } else if (terms[0]) {
    value = terms[0];
  }

  return {
    value,
    footer: `Plazo promedio: ${creditCount} Crédito ${cashCount} Contado`,
  };
}

function vendorPaymentCondition(value?: string | null): string {
  const days = paymentTermDays(value);
  if (days === 0) return 'Contado';
  if (days !== null) return `${days} días`;
  return value?.trim() || '—';
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function invoiceOutstanding(invoice: PurchaseInvoice): number {
  return Math.max(
    0,
    Number(invoice.total ?? 0) -
      Number(invoice.paidAmount ?? 0) -
      Number(invoice.creditedAmount ?? 0),
  );
}

function summarizePayable(invoices: PurchaseInvoice[]) {
  const relevant = invoices.filter(
    (invoice) => invoice.status !== 'cancelled' && invoice.status !== 'draft',
  );
  const payable = relevant
    .map((invoice) => {
      const outstanding = invoiceOutstanding(invoice);
      const exchangeRate = Number(invoice.exchangeRate ?? 1);
      const baseOutstanding =
        outstanding * (Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1);
      return { invoice, outstanding, baseOutstanding };
    })
    .filter((entry) => entry.outstanding > 0);

  const now = Date.now();
  const overdue = payable
    .filter(({ invoice }) => {
      if (!invoice.dueDate) return false;
      const dueDate = new Date(invoice.dueDate).getTime();
      return Number.isFinite(dueDate) && dueDate < now;
    })
    .reduce((sum, entry) => sum + entry.baseOutstanding, 0);

  const currency =
    payable[0]?.invoice.baseCurrency ||
    relevant.find((invoice) => invoice.baseCurrency)?.baseCurrency ||
    invoices.find((invoice) => invoice.baseCurrency)?.baseCurrency ||
    'VES';

  return {
    total: roundMoney(payable.reduce((sum, entry) => sum + entry.baseOutstanding, 0)),
    overdue: roundMoney(overdue),
    activeOrders: payable.length,
    currency,
  };
}

type MetricTone = 'secondary' | 'success' | 'error' | 'neutral';

const metricToneStyles: Record<MetricTone, { icon: string; chip: string; ring: string }> = {
  secondary: {
    icon: 'bg-accent-secondary-alpha text-accent-secondary',
    chip: 'text-accent-secondary',
    ring: 'ring-accent-secondary/10',
  },
  success: { icon: 'bg-success/10 text-success', chip: 'text-success', ring: 'ring-success/10' },
  error: { icon: 'bg-error/10 text-error', chip: 'text-error', ring: 'ring-error/10' },
  neutral: {
    icon: 'bg-surface-hover text-text-secondary',
    chip: 'text-text-secondary',
    ring: 'ring-border',
  },
};

function MetricCard({
  label,
  subtitle,
  value,
  loading,
  icon: Icon,
  tone = 'neutral',
  featuredHint,
}: {
  label: string;
  subtitle?: string;
  value: React.ReactNode;
  loading: boolean;
  icon: React.ComponentType<{
    size?: number;
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }>;
  tone?: MetricTone;
  featuredHint?: string;
}) {
  const toneStyle = metricToneStyles[tone];
  return (
    <div
      className={`flex min-h-[132px] flex-col rounded-[12px] border border-border bg-surface p-[16px] ring-1 ${toneStyle.ring}`}
    >
      <div className="flex items-start justify-between gap-[12px]">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-text-primary" title={label}>
            {label}
          </p>
          {subtitle && (
            <p
              className="mt-0.5 truncate text-[11px] font-normal text-text-secondary"
              title={subtitle}
            >
              {subtitle}
            </p>
          )}
        </div>
        <span className={`shrink-0 rounded-lg p-1.5 ${toneStyle.icon}`}>
          <Icon size={14} aria-hidden={true} />
        </span>
      </div>
      <p className="mt-auto pt-[12px] text-[24px] font-bold tabular-nums text-text-primary">
        {loading ? '—' : value}
      </p>
      {featuredHint && (
        <p
          className={`mt-[8px] truncate text-[11px] tabular-nums ${toneStyle.chip}`}
          title={featuredHint}
        >
          {featuredHint}
        </p>
      )}
    </div>
  );
}
