import { Drawer, Switch } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { isAxiosError } from 'axios';
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  CreditCard,
  Ellipsis,
  Smartphone,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { toastService } from '@/core/services/toast-service';
import { useTenantStore } from '@/core/tenant/store';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useCreatePaymentMethod } from '@/modules/cash/hooks/useCreatePaymentMethod';
import {
  usePaymentMethods,
  type PaymentDestinationType,
  type PaymentMethod,
  type PaymentMethodType,
} from '@/modules/cash/hooks/usePaymentMethods';
import { useUpdatePaymentMethod } from '@/modules/cash/hooks/useUpdatePaymentMethod';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import { useTaxes } from '@/modules/localization/hooks/useTaxes';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import {
  applyServerErrors,
  clearServerErrors,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  paymentMethodFormSchema,
  type PaymentMethodFormValues,
} from '@/shared/validation/payment-method';

const typeLabels: Record<PaymentMethodType, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD_POS: 'Tarjeta / punto',
  DIGITAL: 'Digital',
  OTHER: 'Otro',
};

const typeIcons: Record<PaymentMethodType, LucideIcon> = {
  CASH: Banknote,
  TRANSFER: ArrowLeftRight,
  CARD_POS: CreditCard,
  DIGITAL: Smartphone,
  OTHER: Ellipsis,
};

function PaymentMethodTypeIcon({
  type,
  size = 14,
  className,
}: {
  type: PaymentMethodType;
  size?: number;
  className?: string;
}) {
  const Icon = typeIcons[type] ?? Ellipsis;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

const destinationLabels: Record<PaymentDestinationType, string> = {
  CASH_DRAWER: 'Caja / gaveta',
  BANK_ACCOUNT: 'Cuenta bancaria',
  WALLET: 'Billetera',
};

const destinationsForType: Record<PaymentMethodType, PaymentDestinationType[]> = {
  CASH: ['CASH_DRAWER'],
  TRANSFER: ['BANK_ACCOUNT'],
  CARD_POS: ['BANK_ACCOUNT'],
  DIGITAL: ['BANK_ACCOUNT', 'WALLET'],
  OTHER: ['BANK_ACCOUNT', 'WALLET'],
};

const defaultDestinationForType = (type: PaymentMethodType): PaymentDestinationType =>
  destinationsForType[type][0];

const defaultValues: PaymentMethodFormValues = {
  name: '',
  type: 'TRANSFER',
  destinationType: 'BANK_ACCOUNT',
  commissionPercent: undefined,
  defaultAccountId: undefined,
  defaultWalletId: undefined,
  isActive: true,
  applyTransactionTax: false,
  transactionTaxId: undefined,
};

export function PaymentMethodListView() {
  const { t } = useTranslation();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  const { data: methods = [], isLoading, isError, refetch, isFetching } = usePaymentMethods();
  const { data: accounts = [] } = useBankAccounts();
  const { data: wallets = [] } = useWallets();
  const { data: taxes = [] } = useTaxes();
  const transactionTaxes = taxes.filter((tax) => tax.type === 'TRANSACTION_TAX' && tax.isActive);
  const localizationFeatures = tenant?.localization?.features;
  const requiresIgtf =
    localizationFeatures?.requiresIgtf ?? localizationFeatures?.requiresIGTF ?? false;
  const isIgtfRelevant = requiresIgtf || tenant?.isSpecialTaxpayer === true;
  const baseCurrency = tenant?.baseCurrency?.toUpperCase();

  const methodCurrency = (method: PaymentMethod) => {
    if (method.defaultDestinationCurrency) return method.defaultDestinationCurrency.toUpperCase();
    if (method.defaultAccountId) {
      return accounts
        .find((account) => account.id === method.defaultAccountId)
        ?.currency.toUpperCase();
    }
    if (method.defaultWalletId) {
      return wallets.find((wallet) => wallet.id === method.defaultWalletId)?.currency.toUpperCase();
    }
    return undefined;
  };
  const foreignMethodsWithoutIgtf = methods.filter((method) => {
    const currency = methodCurrency(method);
    return (
      isIgtfRelevant &&
      !!baseCurrency &&
      !!currency &&
      currency !== baseCurrency &&
      method.isActive &&
      !method.applyTransactionTax
    );
  });
  const createMethod = useCreatePaymentMethod();
  const updateMethod = useUpdatePaymentMethod();
  const [showForm, setShowForm] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethod | null>(null);
  const [serverError, setServerError] = useState('');

  const form = useForm({
    defaultValues,
    validators: { onSubmit: paymentMethodFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      const commissionRate =
        value.commissionPercent === undefined ? null : value.commissionPercent / 100;
      const data = {
        name: value.name.trim(),
        type: value.type,
        destinationType: value.destinationType,
        commissionRate,
        isActive: value.isActive,
        defaultAccountId: value.defaultAccountId || null,
        defaultWalletId: value.defaultWalletId || null,
        applyTransactionTax: value.applyTransactionTax ?? false,
        transactionTaxId: value.applyTransactionTax ? value.transactionTaxId || null : null,
      };

      try {
        if (editingMethod) {
          await updateMethod.mutateAsync({ id: editingMethod.id, data });
          toastService.success('Método actualizado', 'Los cambios se guardaron correctamente.');
        } else {
          await createMethod.mutateAsync({
            name: data.name,
            type: data.type,
            destinationType: data.destinationType,
            commissionRate: data.commissionRate ?? undefined,
            defaultAccountId: data.defaultAccountId,
            defaultWalletId: data.defaultWalletId,
            applyTransactionTax: data.applyTransactionTax,
            transactionTaxId: data.transactionTaxId,
          });
          toastService.success('Método creado', 'El método de pago está disponible.');
        }
        form.reset(defaultValues);
        setEditingMethod(null);
        setShowForm(false);
      } catch (error) {
        const timedOut =
          isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
        if (timedOut) {
          await refetch();
          toastService.error(
            'No se confirmó el cambio',
            'La solicitud agotó el tiempo de espera. Revisa la lista antes de volver a guardar.',
          );
        }
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const type = useStore(form.store, (state) => state.values.type);
  const destinationType = useStore(form.store, (state) => state.values.destinationType);
  const isActive = useStore(form.store, (state) => state.values.isActive);
  const defaultAccountId = useStore(form.store, (state) => state.values.defaultAccountId);
  const defaultWalletId = useStore(form.store, (state) => state.values.defaultWalletId);
  const applyTransactionTax = useStore(form.store, (state) => state.values.applyTransactionTax);

  const changeType = (nextType: PaymentMethodType) => {
    const allowed = destinationsForType[nextType];
    form.setFieldValue('type', nextType);
    if (!allowed.includes(destinationType)) {
      form.setFieldValue('destinationType', defaultDestinationForType(nextType));
      form.setFieldValue('defaultAccountId', undefined);
      form.setFieldValue('defaultWalletId', undefined);
    }
  };

  const closeForm = () => {
    clearServerErrors(form);
    setServerError('');
    setEditingMethod(null);
    form.reset(defaultValues);
    setShowForm(false);
  };

  const openCreateForm = () => {
    closeForm();
    setShowForm(true);
  };

  const openEditForm = (method: PaymentMethod) => {
    clearServerErrors(form);
    setServerError('');
    setEditingMethod(method);
    setShowForm(true);
  };

  useEffect(() => {
    if (!showForm || !editingMethod) return;

    form.reset(
      {
        name: editingMethod.name,
        type: editingMethod.type,
        destinationType:
          editingMethod.destinationType ?? defaultDestinationForType(editingMethod.type),
        commissionPercent:
          editingMethod.commissionRate === null ? undefined : editingMethod.commissionRate * 100,
        defaultAccountId: editingMethod.defaultAccountId ?? undefined,
        defaultWalletId: editingMethod.defaultWalletId ?? undefined,
        isActive: editingMethod.isActive,
        applyTransactionTax: editingMethod.applyTransactionTax ?? false,
        transactionTaxId: editingMethod.transactionTaxId ?? undefined,
      },
      { keepDefaultValues: true },
    );
  }, [showForm, editingMethod, form]);

  useEffect(() => {
    if (!showForm || editingMethod) return;
    if (
      destinationType === 'BANK_ACCOUNT' &&
      defaultAccountId === undefined &&
      accounts.length === 1
    ) {
      form.setFieldValue('defaultAccountId', accounts[0].id);
    }
    if (destinationType === 'WALLET' && defaultWalletId === undefined && wallets.length === 1) {
      form.setFieldValue('defaultWalletId', wallets[0].id);
    }
  }, [
    showForm,
    editingMethod,
    destinationType,
    defaultAccountId,
    defaultWalletId,
    accounts,
    wallets,
    form,
  ]);

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return methods;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...methods].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [methods, sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<PaymentMethod>[] = [
    {
      key: 'name',
      label: 'Método',
      sortable: true,
      render: (value) => <span className="font-medium text-text-primary">{String(value)}</span>,
    },
    {
      key: 'type',
      label: 'Tipo',
      width: 160,
      render: (value) => {
        const methodType = value as PaymentMethodType;
        const styles: Record<PaymentMethodType, string> = {
          CASH: 'bg-success/10 text-success',
          TRANSFER: 'bg-info/10 text-info',
          CARD_POS: 'bg-accent-alpha text-accent',
          DIGITAL: 'bg-accent-secondary-alpha text-accent-secondary',
          OTHER: 'bg-surface-hover text-text-secondary',
        };
        return (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[methodType] ?? styles.OTHER}`}
          >
            <PaymentMethodTypeIcon type={methodType} size={12} />
            {typeLabels[methodType] ?? String(value)}
          </span>
        );
      },
    },
    {
      key: 'destinationType',
      label: 'Destino',
      width: 150,
      render: (value, row) => (
        <span className="inline-flex items-center rounded-full border border-border bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
          {
            destinationLabels[
              (value ?? row.destinationType ?? 'CASH_DRAWER') as PaymentDestinationType
            ]
          }
        </span>
      ),
    },
    {
      key: 'commissionRate',
      label: 'Comisión',
      width: 100,
      align: 'right',
      render: (value) => {
        const rate = value === null || value === undefined ? 0 : Number(value);
        if (!rate) return <span className="text-text-muted">Sin recargo</span>;
        return (
          <span className="inline-flex items-center rounded-md bg-warning/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-warning">
            {(rate * 100).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%
          </span>
        );
      },
    },
    {
      key: 'applyTransactionTax',
      label: 'IGTF',
      width: 150,
      render: (value, row) => {
        if (!requiresIgtf) return <span className="text-text-muted">—</span>;
        if (!value) {
          return (
            <span className="inline-flex items-center rounded-md bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-text-secondary">
              Exento de IGTF
            </span>
          );
        }
        const tax = taxes.find((item) => item.id === row.transactionTaxId);
        return (
          <span className="inline-flex items-center rounded-md bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning">
            IGTF ({Number(tax?.rate ?? 3).toLocaleString('es-VE')}%)
          </span>
        );
      },
    },
    {
      key: 'defaultAccountId',
      label: 'Cuenta / billetera por defecto',
      width: 200,
      render: (_, row) => {
        const name = row.defaultWalletId
          ? (wallets.find((wallet) => wallet.id === row.defaultWalletId)?.name ?? 'Billetera')
          : row.defaultAccountId
            ? (accounts.find((account) => account.id === row.defaultAccountId)?.name ?? 'Cuenta')
            : null;
        return name ? (
          <span className="text-sm text-text-primary">{name}</span>
        ) : (
          <span className="text-text-muted">—</span>
        );
      },
    },
    {
      key: 'isActive',
      label: 'Estado',
      width: 220,
      render: (value, row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              value ? 'bg-success/10 text-success' : 'bg-surface-hover text-text-secondary'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${value ? 'bg-success' : 'bg-text-muted'}`}
              aria-hidden="true"
            />
            {value ? 'Activo' : 'Inactivo'}
          </span>
          {row.isActive && row.linkedDestinationInactive && (
            <span className="inline-flex items-center rounded-full bg-warning/10 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
              Cuenta asociada inactiva — reasignar
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: '',
      width: 100,
      align: 'right',
      render: (_, row) => (
        <button
          type="button"
          onClick={() => openEditForm(row)}
          className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent hover:text-accent"
        >
          Editar
        </button>
      ),
    },
  ];
  const visibleColumns = requiresIgtf
    ? columns
    : columns.filter((column) => column.key !== 'applyTransactionTax');

  const isSaving = createMethod.isPending || updateMethod.isPending;
  const isSystemMethod = editingMethod?.isSystem === true;
  const selectedDestinationCurrency =
    destinationType === 'BANK_ACCOUNT'
      ? (accounts.find((account) => account.id === defaultAccountId)?.currency ??
        (editingMethod?.destinationType === destinationType
          ? editingMethod.defaultDestinationCurrency
          : undefined))
      : destinationType === 'WALLET'
        ? (wallets.find((wallet) => wallet.id === defaultWalletId)?.currency ??
          (editingMethod?.destinationType === destinationType
            ? editingMethod.defaultDestinationCurrency
            : undefined))
        : undefined;
  const selectedDestinationIsForeign =
    isIgtfRelevant &&
    !!baseCurrency &&
    !!selectedDestinationCurrency &&
    selectedDestinationCurrency.toUpperCase() !== baseCurrency;

  const methodFields = (
    <form
      id="payment-method-form"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      className="space-y-4"
    >
      {isSystemMethod && (
        <p className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-secondary">
          Método del sistema: solo puedes ajustar comisión e IGTF. El tipo, destino y estado quedan
          fijos para no romper el flujo de caja.
        </p>
      )}
      {selectedDestinationIsForeign && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-text-primary"
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <p>
            Este método recibe en {selectedDestinationCurrency}. Revisa si corresponde activar{' '}
            <strong>Aplica IGTF (3%)</strong>.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <FormInput
          form={form}
          name="name"
          label="Nombre"
          placeholder="Ej. Pago móvil"
          required
          disabled={isSystemMethod}
        />
        <div className="flex items-center gap-2">
          <FormSelect
            form={form}
            name="type"
            label="Tipo"
            disabled={isSystemMethod}
            options={(isSystemMethod ? [{ value: 'CASH', label: 'Efectivo' }] : []).concat([
              { value: 'TRANSFER', label: 'Transferencia' },
              { value: 'CARD_POS', label: 'Tarjeta / punto' },
              { value: 'DIGITAL', label: 'Digital' },
              { value: 'OTHER', label: 'Otro' },
            ])}
            onValueChange={(value) => changeType(value as PaymentMethodType)}
          />
          <span className="mt-7 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary">
            <PaymentMethodTypeIcon type={type} size={16} />
          </span>
        </div>
        <FormSelect
          form={form}
          name="destinationType"
          label="Destino al cobrar"
          disabled={isSystemMethod}
          options={destinationsForType[type].map((destination) => ({
            value: destination,
            label: destinationLabels[destination],
          }))}
          onValueChange={(value) => {
            form.setFieldValue('destinationType', value as PaymentDestinationType);
            form.setFieldValue('defaultAccountId', undefined);
            form.setFieldValue('defaultWalletId', undefined);
          }}
        />
        <FormInput
          form={form}
          name="commissionPercent"
          label="Comisión (%)"
          type="number"
          min={0}
          max={100}
          step="0.01"
          placeholder="0"
        />
        {isIgtfRelevant && (
          <div className="flex items-center gap-2 pt-7 text-sm text-text-primary">
            <Switch
              isSelected={applyTransactionTax ?? false}
              onChange={(selected) => {
                form.setFieldValue('applyTransactionTax', selected);
                if (!selected) form.setFieldValue('transactionTaxId', undefined);
              }}
            >
              <Switch.Content className="flex cursor-pointer items-center gap-2">
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <span>Aplica IGTF (3%)</span>
              </Switch.Content>
            </Switch>
          </div>
        )}
        {applyTransactionTax && (
          <FormSelect
            form={form}
            name="transactionTaxId"
            label="Impuesto de transacción"
            placeholder="Selecciona el impuesto"
            options={transactionTaxes.map((tax) => ({
              value: tax.id,
              label: `${tax.localCode ?? tax.code ?? tax.name} · ${tax.rate}%`,
            }))}
          />
        )}
        {destinationType === 'BANK_ACCOUNT' && (
          <FormSelect
            form={form}
            name="defaultAccountId"
            label="Cuenta por defecto (opcional)"
            placeholder="Sin cuenta por defecto"
            options={accounts.map((account) => ({
              value: account.id,
              label: `${account.name || account.bankName} · ${account.accountNumber}`,
            }))}
          />
        )}
        {destinationType === 'WALLET' && (
          <FormSelect
            form={form}
            name="defaultWalletId"
            label="Billetera por defecto (opcional)"
            placeholder="Sin billetera por defecto"
            options={wallets.map((wallet) => ({ value: wallet.id, label: wallet.name }))}
          />
        )}
        <div className="flex items-center gap-2 pt-7 text-sm text-text-primary">
          <Switch
            isSelected={isActive}
            isDisabled={isSystemMethod}
            onChange={(selected) => form.setFieldValue('isActive', selected)}
          >
            <Switch.Content className="flex cursor-pointer items-center gap-2">
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span>Método activo</span>
            </Switch.Content>
          </Switch>
        </div>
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
        title={t('cash.paymentMethods')}
        subtitle={t('cash.paymentMethodsSubtitle')}
        contentClassName="gap-4"
        onRefresh={refetch}
        refreshing={isFetching}
        pagination={
          <ListPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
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
        {foreignMethodsWithoutIgtf.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary"
          >
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">Hay métodos activos en divisas sin IGTF configurado.</p>
              <p className="text-xs text-text-secondary">
                Revisa {foreignMethodsWithoutIgtf.map((method) => method.name).join(', ')} y activa
                IGTF (3%) cuando corresponda.
              </p>
              {!requiresIgtf && (
                <Link
                  to="/settings"
                  className="inline-flex text-xs font-semibold text-warning underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning"
                >
                  Revisar configuración fiscal
                </Link>
              )}
            </div>
          </div>
        )}
        {isError ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-text-secondary">
              No se pudieron cargar los métodos de pago.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent hover:text-accent"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <VirtualGrid
            data={pagination.pageItems}
            onSort={(col, dir) => {
              setSortColumn(String(col));
              setSortDirection(dir);
            }}
            sortColumn={sortColumn ?? undefined}
            sortDirection={sortDirection}
            columns={visibleColumns}
            loading={isLoading}
            emptyMessage="No hay métodos de pago"
          />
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
                  {editingMethod
                    ? t('cash.paymentMethodForm.edit')
                    : t('cash.paymentMethodForm.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                {methodFields}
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
                    form="payment-method-form"
                    disabled={isSaving}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                  >
                    {isSaving ? t('common.loading') : t('common.save')}
                  </button>
                </div>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}
