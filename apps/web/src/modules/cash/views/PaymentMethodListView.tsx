import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { useForm, useStore } from '@tanstack/react-form';
import { Drawer, Switch } from '@heroui/react';
import { ArrowLeftRight, Banknote, CreditCard, Ellipsis, Smartphone, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { usePaymentMethods, type PaymentDestinationType, type PaymentMethod, type PaymentMethodType } from '@/modules/cash/hooks/usePaymentMethods';
import { useCreatePaymentMethod } from '@/modules/cash/hooks/useCreatePaymentMethod';
import { useUpdatePaymentMethod } from '@/modules/cash/hooks/useUpdatePaymentMethod';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { usePagination } from '@/shared/hooks/usePagination';
import { toastService } from '@/core/services/toast-service';
import { applyServerErrors, clearServerErrors, FormInput, FormSelect, resolveServerErrorMessage } from '@/shared/form';
import { paymentMethodFormSchema, type PaymentMethodFormValues } from '@/shared/validation/payment-method';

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

function PaymentMethodTypeIcon({ type, size = 14, className }: { type: PaymentMethodType; size?: number; className?: string }) {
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
};

export function PaymentMethodListView() {
  const { t } = useTranslation();
  const { data: methods = [], isLoading, isError, refetch, isFetching } = usePaymentMethods();
  const { data: accounts = [] } = useBankAccounts();
  const { data: wallets = [] } = useWallets();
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
      const commissionRate = value.commissionPercent === undefined ? null : value.commissionPercent / 100;
      const data = {
        name: value.name.trim(),
        type: value.type,
        destinationType: value.destinationType,
        commissionRate,
        isActive: value.isActive,
        defaultAccountId: value.defaultAccountId || null,
        defaultWalletId: value.defaultWalletId || null,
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
          });
          toastService.success('Método creado', 'El método de pago está disponible.');
        }
        form.reset(defaultValues);
        setEditingMethod(null);
        setShowForm(false);
      } catch (error) {
        const timedOut = isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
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
        destinationType: editingMethod.destinationType ?? defaultDestinationForType(editingMethod.type),
        commissionPercent: editingMethod.commissionRate === null ? undefined : editingMethod.commissionRate * 100,
        defaultAccountId: editingMethod.defaultAccountId ?? undefined,
        defaultWalletId: editingMethod.defaultWalletId ?? undefined,
        isActive: editingMethod.isActive,
      },
      { keepDefaultValues: true },
    );
  }, [showForm, editingMethod]);

  useEffect(() => {
    if (!showForm || editingMethod) return;
    if (destinationType === 'BANK_ACCOUNT' && defaultAccountId === undefined && accounts.length === 1) {
      form.setFieldValue('defaultAccountId', accounts[0].id);
    }
    if (destinationType === 'WALLET' && defaultWalletId === undefined && wallets.length === 1) {
      form.setFieldValue('defaultWalletId', wallets[0].id);
    }
  }, [showForm, editingMethod, destinationType, defaultAccountId, defaultWalletId, accounts, wallets, form]);

  const pagination = usePagination(methods);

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
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[methodType] ?? styles.OTHER}`}>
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
          {destinationLabels[(value ?? row.destinationType ?? 'CASH_DRAWER') as PaymentDestinationType]}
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
      key: 'defaultAccountId',
      label: 'Cuenta / billetera por defecto',
      width: 200,
      render: (_, row) => {
        const name = row.defaultWalletId
          ? wallets.find((wallet) => wallet.id === row.defaultWalletId)?.name ?? 'Billetera'
          : row.defaultAccountId
            ? accounts.find((account) => account.id === row.defaultAccountId)?.name ?? 'Cuenta'
            : null;
        return name ? <span className="text-sm text-text-primary">{name}</span> : <span className="text-text-muted">—</span>;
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
            <span className={`h-1.5 w-1.5 rounded-full ${value ? 'bg-success' : 'bg-text-muted'}`} aria-hidden="true" />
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
            disabled={row.isSystem}
            onClick={() => openEditForm(row)}
            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
            title={row.isSystem ? 'Método del sistema' : undefined}
          >
            Editar
          </button>
        ),
    },
  ];

  const isSaving = createMethod.isPending || updateMethod.isPending;

  const methodFields = (
    <form
      id="payment-method-form"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-2 gap-4">
        <FormInput form={form} name="name" label="Nombre" placeholder="Ej. Pago móvil" required />
        <div className="flex items-center gap-2">
          <FormSelect
            form={form}
            name="type"
            label="Tipo"
            options={[
              { value: 'TRANSFER', label: 'Transferencia' },
              { value: 'CARD_POS', label: 'Tarjeta / punto' },
              { value: 'DIGITAL', label: 'Digital' },
              { value: 'OTHER', label: 'Otro' },
            ]}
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
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            + {t('common.create')}
          </button>
        }
      >
        {isError ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-text-secondary">No se pudieron cargar los métodos de pago.</p>
            <button type="button" onClick={() => void refetch()} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent hover:text-accent">
              Reintentar
            </button>
          </div>
        ) : (
          <VirtualGrid
            data={pagination.pageItems}
            columns={columns}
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
                  {editingMethod ? t('cash.paymentMethodForm.edit') : t('cash.paymentMethodForm.create')}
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
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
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
