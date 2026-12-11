import { useForm, useStore } from '@tanstack/react-form';
import { ArrowLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Skeleton } from '@/core/components/Skeleton';
import { useCreatePurchaseInvoice } from '@/modules/purchases/hooks/usePurchaseInvoices';
import {
  usePurchaseOrder,
  usePurchaseOrders,
  type PurchaseOrder,
  type PurchaseOrderLine,
} from '@/modules/purchases/hooks/usePurchaseOrders';
import { FormInput, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import {
  purchaseInvoiceFormSchema,
  type PurchaseInvoiceFormValues,
} from '@/shared/validation/purchase-invoice';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function netReceivedQuantity(line: PurchaseOrderLine): number {
  if (!line.productId) return line.quantity;
  return Math.max(0, (line.receivedQuantity ?? 0) - (line.damagedQuantity ?? 0));
}

function vatRate(line: PurchaseOrderLine): number {
  const tax = line.taxes?.find(
    (candidate) => !candidate.isWithholding && candidate.taxType === 'IVA_DEBIT',
  );
  return round(tax?.percentage ?? line.taxRate ?? 0);
}

function lineTaxAmounts(
  line: Pick<
    PurchaseInvoiceFormValues['lines'][number],
    'quantity' | 'unitPrice' | 'discountRate' | 'discountAmount' | 'taxRate'
  >,
  source: PurchaseOrderLine | undefined,
) {
  const gross = line.quantity * line.unitPrice;
  const taxableBase = round(
    Math.max(0, gross - gross * ((line.discountRate ?? 0) / 100) - (line.discountAmount ?? 0)),
  );
  const taxes = source?.taxes?.length
    ? source.taxes
    : (line.taxRate ?? 0) > 0
      ? [{ taxType: 'IVA_DEBIT', percentage: line.taxRate ?? 0, isWithholding: false }]
      : [];
  const vatAmount = round(taxableBase * ((line.taxRate ?? 0) / 100));
  const taxAmount = round(
    taxes.reduce(
      (sum, tax) =>
        sum +
        (!tax.isWithholding
          ? tax.taxType === 'IVA_DEBIT'
            ? vatAmount
            : taxableBase * (tax.percentage / 100)
          : 0),
      0,
    ),
  );
  const withholdingAmount = round(
    taxes.reduce(
      (sum, tax) =>
        sum +
        (tax.isWithholding
          ? (tax.taxType === 'RETE_IVA' ? vatAmount : taxableBase) * (tax.percentage / 100)
          : 0),
      0,
    ),
  );
  return { taxableBase, taxes, taxAmount, withholdingAmount };
}

function buildLineValues(order: PurchaseOrder): PurchaseInvoiceFormValues['lines'] {
  return (
    order.lines?.flatMap<PurchaseInvoiceFormValues['lines'][number]>((line) => {
      const quantity = round(netReceivedQuantity(line));
      if (quantity <= 0) return [];
      const unitPrice = line.unitPrice;
      const taxBreakdown = lineTaxAmounts(
        {
          quantity,
          unitPrice,
          discountRate: line.discountRate ?? undefined,
          discountAmount: line.discountAmount ?? undefined,
          taxRate: vatRate(line),
        },
        line,
      );
      return [
        {
          documentLineId: line.lineId,
          quantity,
          unitPrice,
          taxRate: vatRate(line),
          description: line.description,
          productId: line.productId ?? undefined,
          warehouseId: line.warehouseId ?? undefined,
          unitOfMeasure: line.unitOfMeasure ?? undefined,
          note: undefined,
          taxes: undefined,
          discountRate: line.discountRate ?? undefined,
          discountAmount: line.discountAmount ?? undefined,
          lineTotal: round(
            taxBreakdown.taxableBase + taxBreakdown.taxAmount - taxBreakdown.withholdingAmount,
          ),
        },
      ];
    }) ?? []
  );
}

function computeTotals(
  lines: PurchaseInvoiceFormValues['lines'],
  sourceLines: PurchaseOrderLine[],
) {
  const subtotal = round(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  const discountAmount = round(
    lines.reduce(
      (sum, line) =>
        sum +
        line.quantity * line.unitPrice * ((line.discountRate ?? 0) / 100) +
        (line.discountAmount ?? 0),
      0,
    ),
  );
  const lineTaxes = lines.map((line, index) => lineTaxAmounts(line, sourceLines[index]));
  const taxAmount = round(lineTaxes.reduce((sum, line) => sum + line.taxAmount, 0));
  const withholdingAmount = round(lineTaxes.reduce((sum, line) => sum + line.withholdingAmount, 0));
  const total = round(subtotal - discountAmount + taxAmount - withholdingAmount);
  return { subtotal, discountAmount, taxAmount, withholdingAmount, total };
}

function invoiceTaxes(
  line: PurchaseInvoiceFormValues['lines'][number],
  orderLine: PurchaseOrderLine | undefined,
) {
  const breakdown = lineTaxAmounts(line, orderLine);
  const vatAmount = round(breakdown.taxableBase * ((line.taxRate ?? 0) / 100));
  return breakdown.taxes.map((tax) => {
    const isWithholding = Boolean(tax.isWithholding);
    const baseImponible =
      isWithholding && tax.taxType === 'RETE_IVA' ? vatAmount : breakdown.taxableBase;
    return {
      taxType: tax.taxType,
      baseImponible,
      percentage: tax.percentage,
      amount: round(baseImponible * (tax.percentage / 100)),
      isWithholding,
      isCreditFiscal: !isWithholding && tax.taxType === 'IVA_DEBIT',
    };
  });
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function PurchaseInvoiceForm({ order }: { order: PurchaseOrder }) {
  const { t } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const navigate = useNavigate();
  const createInvoice = useCreatePurchaseInvoice();
  const [serverError, setServerError] = useState('');
  const [supplierAcceptedCurrency, setSupplierAcceptedCurrency] = useState(false);
  const eligibleLines = useMemo(
    () => order.lines?.filter((line) => netReceivedQuantity(line) > 0) ?? [],
    [order.lines],
  );

  const form = useForm({
    defaultValues: {
      purchaseOrderId: order.id,
      invoiceNumber: '',
      controlNumber: '',
      issueDate: today(),
      dueDate: '',
      currency: order.currency || baseCurrency,
      subtotal: 0,
      taxAmount: 0,
      withholdingAmount: 0,
      total: 0,
      notes: '',
      varianceReason: '',
      lines: buildLineValues(order),
    },
    validators: { onSubmit: purchaseInvoiceFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      const lines = value.lines;
      const totals = computeTotals(lines, eligibleLines);
      try {
        const result = await createInvoice.mutateAsync({
          purchaseOrderId: order.id,
          invoiceNumber: value.invoiceNumber.trim(),
          controlNumber: value.controlNumber?.trim() || undefined,
          issueDate: value.issueDate,
          dueDate: value.dueDate || undefined,
          currency: value.currency,
          supplierAcceptedCurrency: value.currency !== order.currency && supplierAcceptedCurrency,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          withholdingAmount: totals.withholdingAmount,
          total: totals.total,
          notes: value.notes || undefined,
          varianceReason: value.varianceReason?.trim() || undefined,
          lines: lines.map((line, index) => ({
            documentLineId: line.documentLineId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate,
            description: line.description,
            productId: line.productId,
            warehouseId: line.warehouseId,
            unitOfMeasure: line.unitOfMeasure,
            note: line.note,
            discountRate: line.discountRate,
            discountAmount: line.discountAmount,
            lineTotal: line.lineTotal,
            taxes: invoiceTaxes(line, eligibleLines[index]),
          })),
        });
        const created = result as { id?: string; data?: { id?: string; data?: { id?: string } } };
        const id = created?.id ?? created?.data?.id ?? created?.data?.data?.id;
        navigate(id ? `/purchasing/invoices/${id}` : '/purchasing/invoices');
      } catch (error) {
        const outcome = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(outcome, 'No se pudo registrar la factura.'));
      }
    },
  });

  const lines = useStore(form.store, (state) => state.values.lines ?? []);
  const invoiceCurrency = useStore(form.store, (state) => state.values.currency);
  const totals = useMemo(() => computeTotals(lines, eligibleLines), [lines, eligibleLines]);

  if (eligibleLines.length === 0) {
    return (
      <div className="p-6">
        <p className="text-sm text-text-secondary">
          La orden {order.documentId} no tiene cantidades recibidas disponibles para facturar.
        </p>
      </div>
    );
  }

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
        <div>
          <h1 className="text-lg font-bold text-text-primary">Nueva factura de compra</h1>
          <p className="text-xs text-text-secondary">
            Orden {order.documentId} · {order.vendorName || order.vendorId}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          {serverError ? (
            <p
              role="alert"
              className="rounded-lg border border-danger bg-danger/10 px-3 py-2 text-sm text-danger"
            >
              {serverError}
            </p>
          ) : null}

          <section className="rounded-xl border border-border p-5">
            <h2 className="mb-4 text-sm font-semibold text-text-primary">Datos de la factura</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <FormInput form={form} name="invoiceNumber" label="Número de factura" required />
              <FormInput form={form} name="controlNumber" label="Número de control" />
              <FormInput
                form={form}
                name="issueDate"
                label="Fecha de emisión"
                type="date"
                required
              />
              <FormInput form={form} name="dueDate" label="Fecha de vencimiento" type="date" />
              <FormInput form={form} name="currency" label="Moneda" required maxLength={3} />
              <FormInput form={form} name="varianceReason" label="Motivo de discrepancia" />
            </div>
            {invoiceCurrency !== order.currency && (
              <label className="mt-4 flex items-start gap-2 text-sm text-text-secondary">
                <input
                  type="checkbox"
                  checked={supplierAcceptedCurrency}
                  onChange={(event) => setSupplierAcceptedCurrency(event.target.checked)}
                  required
                  className="mt-0.5"
                />
                <span>
                  {t('purchasing.supplierCurrencyAcceptanceLabel')}
                  <span className="mt-1 block text-xs">
                    {t('purchasing.supplierCurrencyAcceptanceHelp')}
                  </span>
                </span>
              </label>
            )}
            <div className="mt-4">
              <FormInput form={form} name="notes" label="Notas" multiline />
            </div>
          </section>

          <section className="rounded-xl border border-border p-5">
            <h2 className="mb-4 text-sm font-semibold text-text-primary">Líneas facturables</h2>
            <div className="space-y-3">
              {lines.map((line, index) => {
                const source = eligibleLines[index];
                return (
                  <div key={line.documentLineId} className="rounded-lg border border-border p-4">
                    <p className="mb-3 text-sm font-medium text-text-primary">
                      {source?.description || line.description || line.documentLineId}
                    </p>
                    <div className="grid gap-3 md:grid-cols-4">
                      <FormInput
                        form={form}
                        name={`lines[${index}].quantity` as never}
                        label="Cantidad"
                        type="number"
                        min={0}
                        step="0.0001"
                        required
                      />
                      <FormInput
                        form={form}
                        name={`lines[${index}].unitPrice` as never}
                        label="Precio unitario"
                        type="number"
                        min={0}
                        step="0.01"
                        required
                      />
                      <FormInput
                        form={form}
                        name={`lines[${index}].taxRate` as never}
                        label="IVA %"
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                      />
                      <FormInput
                        form={form}
                        name={`lines[${index}].discountRate` as never}
                        label="Descuento %"
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                      />
                    </div>
                    {source ? (
                      <p className="mt-2 text-xs text-text-secondary">
                        Recibido neto:{' '}
                        {netReceivedQuantity(source).toLocaleString('es-VE', {
                          maximumFractionDigits: 4,
                        })}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-border p-5">
            <h2 className="mb-4 text-sm font-semibold text-text-primary">Totales</h2>
            <dl className="grid gap-2 text-sm md:grid-cols-4">
              <div>
                <dt className="text-text-secondary">Subtotal</dt>
                <dd className="font-medium">{formatMoney(totals.subtotal, order.currency)}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Impuestos</dt>
                <dd className="font-medium">{formatMoney(totals.taxAmount, order.currency)}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Retenciones</dt>
                <dd className="font-medium">
                  {formatMoney(totals.withholdingAmount, order.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-text-secondary">Total</dt>
                <dd className="font-medium">{formatMoney(totals.total, order.currency)}</dd>
              </div>
            </dl>
          </section>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate('/purchasing/invoices')}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={createInvoice.isPending}
              onClick={() => void form.handleSubmit()}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
            >
              {createInvoice.isPending ? 'Registrando...' : 'Registrar factura'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PurchaseInvoiceFormView() {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get('order');
  const { data: orders, isLoading } = usePurchaseOrders();
  const { data: orderFromId, isLoading: isLoadingOrder } = usePurchaseOrder(orderId ?? undefined);
  const navigate = useNavigate();

  if (isLoading || isLoadingOrder) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton height={28} width="35%" />
        <Skeleton height={220} />
      </div>
    );
  }

  if (orderId && orderFromId) {
    return <PurchaseInvoiceForm key={orderFromId.id} order={orderFromId} />;
  }

  if (orderId && !orderFromId) {
    return <p className="p-6 text-sm text-danger">No se encontró la orden de compra indicada.</p>;
  }

  const available = (orders ?? []).filter((order) =>
    ['approved', 'in_transit', 'received', 'partial', 'invoiced'].includes(order.status),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">Nueva factura de compra</h1>
        <p className="text-xs text-text-secondary">
          Selecciona una orden con cantidades recibidas o conceptos no inventariables
        </p>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-3xl space-y-3">
          {available.length === 0 ? (
            <p className="text-sm text-text-secondary">
              No hay órdenes recibidas pendientes de facturación.
            </p>
          ) : (
            available.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => navigate(`/purchasing/invoices/new?order=${order.id}`)}
                className="flex w-full items-center justify-between rounded-lg border border-border p-4 text-left hover:bg-surface-hover"
              >
                <div>
                  <p className="text-sm font-medium text-text-primary">{order.documentId}</p>
                  <p className="text-xs text-text-secondary">
                    {order.vendorName || order.vendorId}
                  </p>
                </div>
                <span className="rounded bg-surface px-2 py-1 text-xs text-text-secondary">
                  {order.status}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
