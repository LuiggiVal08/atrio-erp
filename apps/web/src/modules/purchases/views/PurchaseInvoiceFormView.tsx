import { useMemo, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { ArrowLeft } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Skeleton } from '@/core/components/Skeleton';
import {
  useCreatePurchaseInvoice,
  type CreatePurchaseInvoiceInput,
} from '@/modules/purchases/hooks/usePurchaseInvoices';
import {
  usePurchaseOrder,
  usePurchaseOrders,
  type PurchaseOrder,
  type PurchaseOrderLine,
} from '@/modules/purchases/hooks/usePurchaseOrders';
import { FormInput, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { formatMoney } from '@/shared/lib/format';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import {
  purchaseInvoiceFormSchema,
  type PurchaseInvoiceFormValues,
} from '@/shared/validation/purchase-invoice';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function netReceivedQuantity(line: PurchaseOrderLine): number {
  return Math.max(0, (line.receivedQuantity ?? line.quantity) - (line.damagedQuantity ?? 0));
}

function vatRate(line: PurchaseOrderLine): number {
  const tax = line.taxes?.find((candidate) => !candidate.isWithholding && candidate.taxType === 'IVA_DEBIT');
  return round(tax?.percentage ?? line.taxRate ?? 0);
}

function withholdingRate(line: PurchaseOrderLine): number {
  return round(
    line.taxes?.filter((tax) => tax.isWithholding).reduce((sum, tax) => sum + tax.percentage, 0) ?? 0,
  );
}

function buildLineValues(order: PurchaseOrder): PurchaseInvoiceFormValues['lines'] {
  return order.lines?.flatMap<PurchaseInvoiceFormValues['lines'][number]>((line) => {
    const quantity = round(netReceivedQuantity(line));
    if (quantity <= 0) return [];
    const unitPrice = line.unitPrice;
    const base = round(quantity * unitPrice);
    const discount = round(base * ((line.discountRate ?? 0) / 100) + (line.discountAmount ?? 0));
    const taxable = round(base - discount);
    const taxAmount = round(taxable * (vatRate(line) / 100));
    const withholdingAmount = round(taxable * (withholdingRate(line) / 100));
    return [{
      documentLineId: line.lineId,
      quantity,
      unitPrice,
      taxRate: vatRate(line),
      description: line.description,
      productId: line.productId,
      warehouseId: line.warehouseId,
      unitOfMeasure: undefined,
      note: undefined,
      taxes: undefined,
      discountRate: line.discountRate ?? undefined,
      discountAmount: line.discountAmount ?? undefined,
      lineTotal: round(taxable + taxAmount - withholdingAmount),
    }];
  }) ?? [];
}

function computeTotals(
  lines: PurchaseInvoiceFormValues['lines'],
  sourceLines: PurchaseOrderLine[],
) {
  const subtotal = round(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  const discountAmount = round(
    lines.reduce(
      (sum, line) => sum + line.quantity * line.unitPrice * ((line.discountRate ?? 0) / 100) + (line.discountAmount ?? 0),
      0,
    ),
  );
  const taxAmount = round(
    lines.reduce(
      (sum, line) =>
        sum + Math.max(0, line.quantity * line.unitPrice - line.quantity * line.unitPrice * ((line.discountRate ?? 0) / 100)) * ((line.taxRate ?? 0) / 100),
      0,
    ),
  );
  const withholdingAmount = round(
    lines.reduce((sum, line, index) => {
      const source = sourceLines[index];
      return sum + (source ? Math.max(0, line.quantity * line.unitPrice) * (withholdingRate(source) / 100) : 0);
    }, 0),
  );
  const total = round(subtotal - discountAmount + taxAmount - withholdingAmount);
  return { subtotal, discountAmount, taxAmount, withholdingAmount, total };
}

function invoiceTaxes(
  line: PurchaseInvoiceFormValues['lines'][number],
  orderLine: PurchaseOrderLine | undefined,
) {
  const base = round(line.quantity * line.unitPrice * (1 - (line.discountRate ?? 0) / 100));
  const taxes: NonNullable<CreatePurchaseInvoiceInput['lines'][number]['taxes']> = [];
  if ((line.taxRate ?? 0) > 0) {
    const amount = round(base * ((line.taxRate ?? 0) / 100));
    taxes.push({
      taxType: 'IVA_DEBIT',
      baseImponible: base,
      percentage: line.taxRate ?? 0,
      amount,
      isWithholding: false,
      isCreditFiscal: true,
    });
  }
  orderLine?.taxes
    ?.filter((tax) => tax.isWithholding)
    .forEach((tax) => {
      taxes.push({
        taxType: tax.taxType,
        baseImponible: base,
        percentage: tax.percentage,
        amount: round(base * (tax.percentage / 100)),
        isWithholding: true,
        isCreditFiscal: false,
      });
    });
  return taxes;
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function PurchaseInvoiceForm({ order }: { order: PurchaseOrder }) {
  const baseCurrency = useBaseCurrency();
  const navigate = useNavigate();
  const createInvoice = useCreatePurchaseInvoice();
  const [serverError, setServerError] = useState('');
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
            <p role="alert" className="rounded-lg border border-danger bg-danger/10 px-3 py-2 text-sm text-danger">
              {serverError}
            </p>
          ) : null}

          <section className="rounded-xl border border-border p-5">
            <h2 className="mb-4 text-sm font-semibold text-text-primary">Datos de la factura</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <FormInput form={form} name="invoiceNumber" label="Número de factura" required />
              <FormInput form={form} name="controlNumber" label="Número de control" />
              <FormInput form={form} name="issueDate" label="Fecha de emisión" type="date" required />
              <FormInput form={form} name="dueDate" label="Fecha de vencimiento" type="date" />
              <FormInput form={form} name="currency" label="Moneda" required maxLength={3} />
              <FormInput form={form} name="varianceReason" label="Motivo de discrepancia" />
            </div>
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
                        Recibido neto: {netReceivedQuantity(source).toLocaleString('es-VE', { maximumFractionDigits: 4 })}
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
              <div><dt className="text-text-secondary">Subtotal</dt><dd className="font-medium">{formatMoney(totals.subtotal, order.currency)}</dd></div>
              <div><dt className="text-text-secondary">Impuestos</dt><dd className="font-medium">{formatMoney(totals.taxAmount, order.currency)}</dd></div>
              <div><dt className="text-text-secondary">Retenciones</dt><dd className="font-medium">{formatMoney(totals.withholdingAmount, order.currency)}</dd></div>
              <div><dt className="text-text-secondary">Total</dt><dd className="font-medium">{formatMoney(totals.total, order.currency)}</dd></div>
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
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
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
    ['received', 'partial', 'invoiced'].includes(order.status) && (order.lines ?? []).some((line) => netReceivedQuantity(line) > 0),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">Nueva factura de compra</h1>
        <p className="text-xs text-text-secondary">Selecciona una orden recibida para facturar</p>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-3xl space-y-3">
          {available.length === 0 ? (
            <p className="text-sm text-text-secondary">No hay órdenes recibidas pendientes de facturación.</p>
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
                  <p className="text-xs text-text-secondary">{order.vendorName || order.vendorId}</p>
                </div>
                <span className="rounded bg-surface px-2 py-1 text-xs text-text-secondary">{order.status}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
