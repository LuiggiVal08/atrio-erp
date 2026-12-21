import { useForm, useStore } from '@tanstack/react-form';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { DocumentStateBadge } from '@/core/components/DocumentStateBadge';
import { Skeleton } from '@/core/components/Skeleton';
import { Tabs } from '@/core/components/Tabs';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import {
  useEffectiveCurrencies,
  useTenantCurrencies,
} from '@/modules/localization/hooks/useCurrencyConfig';
import {
  invoiceBalance,
  useApprovePurchaseInvoice,
  useCancelPurchaseInvoice,
  useClosePurchaseInvoice,
  useCreditPurchaseInvoice,
  usePayPurchaseInvoice,
  usePurchaseInvoice,
} from '@/modules/purchases/hooks/usePurchaseInvoices';
import {
  FormInput,
  FormSelect,
  applyServerErrors,
  extractServerMessage,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { formatMoney } from '@/shared/lib/format';
import {
  purchaseInvoiceApproveSchema,
  purchaseInvoiceCancelSchema,
  purchaseInvoiceCreditSchema,
  purchaseInvoicePaymentSchema,
  type PurchaseInvoicePaymentValues,
} from '@/shared/validation/purchase-invoice';

const steps = [
  { key: 'pending', label: 'Pendiente' },
  { key: 'matched', label: 'Conciliada' },
  { key: 'partially_paid', label: 'Pago parcial' },
  { key: 'paid', label: 'Pagada' },
  { key: 'closed', label: 'Cerrada' },
];

const paymentMethodOptions = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'mobile_payment', label: 'Pago móvil' },
  { value: 'digital', label: 'Digital' },
  { value: 'point', label: 'Punto' },
  { value: 'other', label: 'Otro' },
];

export function PurchaseInvoiceDetailView() {
  const baseCurrency = useBaseCurrency();
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: invoice, isLoading, isError, refetch } = usePurchaseInvoice(id);
  const { data: registers } = useCashRegisters();
  const { data: bankAccounts } = useBankAccounts();
  const approve = useApprovePurchaseInvoice();
  const pay = usePayPurchaseInvoice();
  const credit = useCreditPurchaseInvoice();
  const close = useClosePurchaseInvoice();
  const cancel = useCancelPurchaseInvoice();
  const [actionError, setActionError] = useState('');
  const [paymentSource, setPaymentSource] = useState<'cash' | 'bank'>('cash');

  const approveForm = useForm({
    defaultValues: { varianceReason: '' },
    validators: { onSubmit: purchaseInvoiceApproveSchema },
    onSubmit: async ({ value }) => {
      if (!invoice) return;
      setActionError('');
      try {
        await approve.mutateAsync({ id: invoice.id, varianceReason: value.varianceReason });
      } catch (error) {
        const result = applyServerErrors(approveForm, error);
        setActionError(resolveServerErrorMessage(result, 'No se pudo aprobar la factura.'));
      }
    },
  });

  const paymentForm = useForm({
    defaultValues: {
      cashRegisterId: '',
      bankAccountId: '',
      amount: 0,
      currency: baseCurrency,
      paymentReference: '',
      paymentMethod: 'cash',
      exchangeRate: undefined,
      rateReason: '',
    } as PurchaseInvoicePaymentValues,
    validators: { onSubmit: purchaseInvoicePaymentSchema },
    onSubmit: async ({ value }) => {
      if (!invoice) return;
      setActionError('');
      try {
        await pay.mutateAsync({
          id: invoice.id,
          amount: Number(value.amount),
          currency: value.currency,
          paymentReference: value.paymentReference.trim(),
          paymentMethod: value.paymentMethod,
          ...(value.exchangeRate ? { exchangeRate: Number(value.exchangeRate) } : {}),
          ...(value.rateReason?.trim() ? { rateReason: value.rateReason.trim() } : {}),
          ...(paymentSource === 'cash' && value.cashRegisterId
            ? { cashRegisterId: value.cashRegisterId }
            : {}),
          ...(paymentSource === 'bank' && value.bankAccountId
            ? { bankAccountId: value.bankAccountId }
            : {}),
        });
      } catch (error) {
        const result = applyServerErrors(paymentForm, error);
        setActionError(resolveServerErrorMessage(result, 'No se pudo registrar el pago.'));
      }
    },
  });

  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const cashRegisterId = useStore(paymentForm.store, (state) => state.values.cashRegisterId);
  const bankAccountId = useStore(paymentForm.store, (state) => state.values.bankAccountId);
  const paymentCurrency = useStore(paymentForm.store, (state) => state.values.currency);
  const paymentAmount = useStore(paymentForm.store, (state) => state.values.amount);
  const manualExchangeRate = useStore(paymentForm.store, (state) => state.values.exchangeRate);
  const selectedRegister = registers?.find((register) => register.id === cashRegisterId);
  const { data: effectiveCurrencies = [] } = useEffectiveCurrencies(selectedRegister?.branchId);
  const bankCurrency = bankAccounts?.find((account) => account.id === bankAccountId)?.currency;
  const allowedCurrencies = effectiveCurrencies.length
    ? effectiveCurrencies.map((item) => item.currency)
    : tenantCurrencies.filter((item) => item.isEnabled).map((item) => item.currency);
  const bankCurrencyOption =
    paymentSource === 'bank' && bankCurrency && allowedCurrencies.includes(bankCurrency)
      ? bankCurrency
      : null;
  const optionCurrencies = allowedCurrencies.length
    ? bankCurrencyOption
      ? [bankCurrencyOption, ...allowedCurrencies]
      : allowedCurrencies
    : [invoice?.currency ?? baseCurrency];
  const paymentCurrencyOptions = Array.from(new Set(optionCurrencies)).map((currency) => ({
    value: currency,
    label: currency,
  }));
  const estimatedBaseAmount =
    manualExchangeRate && manualExchangeRate > 0 ? paymentAmount * manualExchangeRate : null;

  const creditForm = useForm({
    defaultValues: { amount: 0, reason: '' },
    validators: { onSubmit: purchaseInvoiceCreditSchema },
    onSubmit: async ({ value }) => {
      if (!invoice) return;
      setActionError('');
      try {
        await credit.mutateAsync({ id: invoice.id, ...value });
      } catch (error) {
        const result = applyServerErrors(creditForm, error);
        setActionError(resolveServerErrorMessage(result, 'No se pudo aplicar el crédito.'));
      }
    },
  });

  const cancelForm = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: purchaseInvoiceCancelSchema },
    onSubmit: async ({ value }) => {
      if (!invoice) return;
      setActionError('');
      try {
        await cancel.mutateAsync({ id: invoice.id, reason: value.reason });
      } catch (error) {
        const result = applyServerErrors(cancelForm, error);
        setActionError(resolveServerErrorMessage(result, 'No se pudo anular la factura.'));
      }
    },
  });

  useEffect(() => {
    if (!invoice) return;
    approveForm.reset({ varianceReason: '' });
    paymentForm.reset({
      cashRegisterId: '',
      amount: invoiceBalance(invoice),
      currency: invoice.currency,
      paymentReference: '',
      paymentMethod: 'cash',
      exchangeRate: undefined,
      rateReason: '',
    });
    creditForm.reset({ amount: 0, reason: '' });
    cancelForm.reset({ reason: '' });
  }, [invoice, approveForm, paymentForm, creditForm, cancelForm]);

  if (isLoading) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton height={28} width="40%" />
        <Skeleton height={120} />
        <Skeleton height={280} />
      </div>
    );
  }

  if (isError || !invoice) {
    return (
      <div className="p-6">
        <p role="alert" className="text-sm text-danger">
          No se pudo cargar la factura.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-lg border border-border px-3 py-1.5 text-sm"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const balance = invoiceBalance(invoice);
  const currentStep = steps.findIndex((step) => step.key === invoice.status);
  const canApprove = invoice.status === 'pending';
  const canSettle = invoice.status === 'matched' || invoice.status === 'partially_paid';
  const canClose = invoice.status === 'paid' || (canSettle && balance <= 0);
  const canCancel = ['pending', 'matched', 'partially_paid'].includes(invoice.status);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border px-6 py-3">
        <button
          type="button"
          onClick={() => navigate('/purchasing/invoices')}
          aria-label="Volver"
          className="rounded-lg border border-border p-1.5 text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-text-primary">{invoice.invoiceNumber}</h1>
            <DocumentStateBadge status={invoice.status as never} size="sm" />
          </div>
          <p className="text-xs text-text-secondary">
            Orden {invoice.purchaseOrderId} · Proveedor {invoice.vendorId}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-6xl space-y-6">
          {actionError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {actionError}
            </p>
          ) : null}

          <ol className="flex flex-wrap items-center gap-2" aria-label="Progreso de la factura">
            {steps.map((step, index) => (
              <li key={step.key} className="flex items-center gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs ${
                    index <= currentStep
                      ? 'bg-accent text-on-accent'
                      : 'bg-surface text-text-secondary'
                  }`}
                >
                  {step.label}
                </span>
                {index < steps.length - 1 ? <span className="text-text-secondary">→</span> : null}
              </li>
            ))}
          </ol>

          <section className="grid gap-4 rounded-xl border border-border p-5 md:grid-cols-4">
            <div>
              <p className="text-xs text-text-secondary">Subtotal</p>
              <p className="font-medium">{formatMoney(invoice.subtotal, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Impuestos</p>
              <p className="font-medium">{formatMoney(invoice.taxAmount, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Crédito fiscal</p>
              <p className="font-medium">
                {formatMoney(invoice.creditFiscalAmount, invoice.currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Total</p>
              <p className="font-medium">{formatMoney(invoice.total, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Pagado</p>
              <p className="font-medium">{formatMoney(invoice.paidAmount, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Créditos aplicados</p>
              <p className="font-medium">{formatMoney(invoice.creditedAmount, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Saldo</p>
              <p className="font-medium">{formatMoney(balance, invoice.currency)}</p>
            </div>
            <div>
              <p className="text-xs text-text-secondary">Conciliación</p>
              <p className="font-medium">{invoice.matchStatus ?? 'Pendiente'}</p>
            </div>
          </section>

          {invoice.matchDetails ? (
            <details className="rounded-xl border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                Detalle de conciliación
              </summary>
              <pre className="mt-3 overflow-auto text-xs text-text-secondary">
                {JSON.stringify(invoice.matchDetails, null, 2)}
              </pre>
            </details>
          ) : null}

          <section className="rounded-xl border border-border p-5">
            <h2 className="mb-3 text-sm font-semibold">Líneas</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-text-secondary">
                  <th className="py-2">Descripción</th>
                  <th className="py-2 text-right">Cantidad</th>
                  <th className="py-2 text-right">Precio</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.lines ?? []).map((line) => (
                  <tr key={line.documentLineId} className="border-b border-border">
                    <td className="py-2">{line.description}</td>
                    <td className="py-2 text-right">
                      {line.quantity.toLocaleString('es-VE', { maximumFractionDigits: 4 })}
                    </td>
                    <td className="py-2 text-right">
                      {formatMoney(line.unitPrice, invoice.currency)}
                    </td>
                    <td className="py-2 text-right">
                      {formatMoney(line.lineTotal, invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            {canApprove ? (
              <form
                className="space-y-3 rounded-xl border border-border p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void approveForm.handleSubmit();
                }}
              >
                <h2 className="text-sm font-semibold">Aprobar factura</h2>
                <FormInput
                  form={approveForm}
                  name="varianceReason"
                  label="Motivo de discrepancia"
                />
                <button
                  type="submit"
                  disabled={approve.isPending}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
                >
                  Aprobar
                </button>
              </form>
            ) : null}

            {canSettle && balance > 0 ? (
              <form
                className="space-y-3 rounded-xl border border-border p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void paymentForm.handleSubmit();
                }}
              >
                <h2 className="text-sm font-semibold">Registrar pago</h2>
                <div className="grid gap-2">
                  <span className="text-xs font-medium">Origen del pago</span>
                  <Tabs
                    items={[
                      { id: 'cash', label: 'Caja' },
                      { id: 'bank', label: 'Cuenta bancaria' },
                    ]}
                    value={paymentSource}
                    onValueChange={(source) => {
                      setPaymentSource(source);
                      paymentForm.setFieldValue(
                        source === 'cash' ? 'bankAccountId' : 'cashRegisterId',
                        '',
                      );
                    }}
                    size="sm"
                    ariaLabel="Origen del pago"
                  />
                </div>
                {paymentSource === 'cash' ? (
                  <FormSelect
                    form={paymentForm}
                    name="cashRegisterId"
                    label="Caja"
                    required
                    placeholder="Selecciona una caja"
                    options={(registers ?? []).map((register) => ({
                      value: register.id,
                      label: register.name,
                    }))}
                  />
                ) : (
                  <FormSelect
                    form={paymentForm}
                    name="bankAccountId"
                    label="Cuenta bancaria"
                    required
                    placeholder="Selecciona una cuenta bancaria"
                    options={(bankAccounts ?? [])
                      .filter((account) => account.isActive)
                      .map((account) => ({
                        value: account.id,
                        label: `${account.bankName} · ${account.accountNumber} · ${account.currency}`,
                      }))}
                  />
                )}
                <FormSelect
                  form={paymentForm}
                  name="paymentMethod"
                  label="Método de pago"
                  required
                  options={paymentMethodOptions}
                />
                <FormSelect
                  form={paymentForm}
                  name="currency"
                  label="Moneda de pago"
                  required
                  options={paymentCurrencyOptions}
                />
                <FormInput
                  form={paymentForm}
                  name="amount"
                  label="Monto"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                />
                {paymentCurrency !== baseCurrency ? (
                  <>
                    <FormInput
                      form={paymentForm}
                      name="exchangeRate"
                      label={`Tasa manual (1 ${paymentCurrency} = ${baseCurrency}) — opcional`}
                      type="number"
                      min={0}
                      step="0.000001"
                    />
                    <FormInput
                      form={paymentForm}
                      name="rateReason"
                      label="Motivo de la tasa manual"
                    />
                    <p className="text-xs text-text-secondary">
                      Si se deja vacía, se usa la tasa oficial vigente al momento del pago.
                    </p>
                    {estimatedBaseAmount !== null ? (
                      <p className="text-xs font-medium text-text-primary">
                        Equivalente estimado en {baseCurrency}:{' '}
                        {formatMoney(estimatedBaseAmount, baseCurrency)}
                      </p>
                    ) : null}
                  </>
                ) : null}
                <FormInput
                  form={paymentForm}
                  name="paymentReference"
                  label="Referencia de pago"
                  required
                />
                {paymentCurrency !== baseCurrency ? (
                  <p className="text-xs text-text-secondary">
                    El IGTF se calcula sobre el monto pagado en {paymentCurrency} y no modifica el
                    saldo de la factura.
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={pay.isPending}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
                >
                  Registrar pago
                </button>
              </form>
            ) : null}

            {canSettle && balance > 0 ? (
              <form
                className="space-y-3 rounded-xl border border-border p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void creditForm.handleSubmit();
                }}
              >
                <h2 className="text-sm font-semibold">Aplicar crédito de proveedor</h2>
                <FormInput
                  form={creditForm}
                  name="amount"
                  label="Monto"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                />
                <FormInput form={creditForm} name="reason" label="Motivo" required />
                <button
                  type="submit"
                  disabled={credit.isPending}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
                >
                  Aplicar crédito
                </button>
              </form>
            ) : null}

            {canClose ? (
              <div className="rounded-xl border border-border p-5">
                <h2 className="mb-3 text-sm font-semibold">Cerrar factura</h2>
                <button
                  type="button"
                  disabled={close.isPending}
                  onClick={() => {
                    setActionError('');
                    close.mutate(invoice.id, {
                      onError: (error) =>
                        setActionError(
                          extractServerMessage(error, 'No se pudo cerrar la factura.'),
                        ),
                    });
                  }}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
                >
                  Cerrar
                </button>
              </div>
            ) : null}

            {canCancel ? (
              <form
                className="space-y-3 rounded-xl border border-border p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void cancelForm.handleSubmit();
                }}
              >
                <h2 className="text-sm font-semibold">Anular factura</h2>
                <FormInput form={cancelForm} name="reason" label="Motivo de anulación" required />
                <button
                  type="submit"
                  disabled={cancel.isPending}
                  className="rounded-lg border border-danger px-4 py-2 text-sm font-medium text-danger disabled:opacity-50"
                >
                  Anular
                </button>
              </form>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
