import { useForm, useStore } from '@tanstack/react-form';
import axios from 'axios';
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

import { DocumentStateBadge } from '@/core/components/DocumentStateBadge';
import { DocumentTimeline } from '@/core/components/DocumentTimeline';
import {
  usePurchaseOrder,
  useApprovePurchaseOrder,
  useReceivePurchaseOrder,
  useCompleteReceivePurchaseOrder,
  useDeletePurchaseOrder,
  useUpdatePurchaseOrder,
  useMarkPurchaseOrderInTransit,
  useUpdatePurchaseOrderStatus,
} from '@/modules/purchases/hooks/usePurchaseOrders';
import type {
  PurchaseOrderLine,
  ReceivePurchaseOrderInput,
} from '@/modules/purchases/hooks/usePurchaseOrders';
import { FormInput, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney, formatNumber, formatRate } from '@/shared/lib/format';
import {
  purchaseOrderExpectedDateSchema,
  type PurchaseOrderExpectedDateValues,
} from '@/shared/validation/purchase-order';

const toDateInput = (value: string) => value.slice(0, 10);

type ReceiptValue = {
  quantity: string;
  damagedQuantity: string;
  unitCost: string;
  lotNumber: string;
  serialNumber: string;
  expirationDate: string;
};
type ReceiptValues = Record<string, ReceiptValue>;
type ReceiptGuideValues = {
  type: string;
  number: string;
  country: string;
  issuedAt: string;
  note: string;
};

type PendingReceipt = {
  operationId: string;
  dispatchGuide?: ReceiptGuideValues;
  lines: ReceivePurchaseOrderInput['lines'];
  values: ReceiptValues;
};

const emptyReceiptValue = (): ReceiptValue => ({
  quantity: '',
  damagedQuantity: '',
  unitCost: '',
  lotNumber: '',
  serialNumber: '',
  expirationDate: '',
});

const receiptValue = (value: ReceiptValue | string | undefined): ReceiptValue => {
  if (typeof value === 'string') return { ...emptyReceiptValue(), quantity: value };
  return { ...emptyReceiptValue(), ...value };
};

const emptyDispatchGuide = (): ReceiptGuideValues => ({
  type: 'guide',
  number: '',
  country: 'VE',
  issuedAt: new Date().toISOString().slice(0, 10),
  note: '',
});

const pendingReceiptKey = (orderId: string) => `atrio-purchase-receipt:${orderId}`;

const readPendingReceipt = (orderId: string): PendingReceipt | null => {
  try {
    const raw = localStorage.getItem(pendingReceiptKey(orderId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingReceipt;
    return {
      ...parsed,
      values: Object.fromEntries(
        Object.entries(parsed.values ?? {}).map(([key, value]) => [key, receiptValue(value)]),
      ),
    };
  } catch {
    return null;
  }
};

const remainingFor = (line: PurchaseOrderLine) => line.quantity - (line.receivedQuantity ?? 0);

const parseDecimal = (raw: string) => {
  const normalized = raw.trim().replace(',', '.');
  return { normalized, value: normalized ? Number(normalized) : 0 };
};

const validDecimal = (normalized: string, value: number, min: number) =>
  Number.isFinite(value) && value >= min && /^\d+(\.\d{1,4})?$/.test(normalized);

const REFERENCE_PATTERN = /^[\p{L}\p{N} _\-/.#]+$/u;

const orderSteps = ['approved', 'in_transit', 'partial', 'received'] as const;

const currentStep = (status: string) => {
  if (status === 'received') return 3;
  if (status === 'partial') return 2;
  if (status === 'in_transit') return 1;
  return 0;
};

export function PurchaseOrderDetailView() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: order, isLoading } = usePurchaseOrder(id);
  const approveMutation = useApprovePurchaseOrder();
  const markInTransitMutation = useMarkPurchaseOrderInTransit();
  const receiveMutation = useReceivePurchaseOrder();
  const completeReceiveMutation = useCompleteReceivePurchaseOrder();
  const deleteMutation = useDeletePurchaseOrder();
  const updateMutation = useUpdatePurchaseOrder();
  const issueMutation = useUpdatePurchaseOrderStatus();
  const [editingExpectedDate, setEditingExpectedDate] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [quantities, setQuantities] = useState<ReceiptValues>({});
  const [dispatchGuide, setDispatchGuide] = useState<ReceiptGuideValues>(emptyDispatchGuide);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [pendingReceipt, setPendingReceipt] = useState<PendingReceipt | null>(null);

  const receivableLines = (order?.lines ?? []).filter(
    (line): line is PurchaseOrderLine & { productId: string; warehouseId: string } =>
      !!line.productId && !!line.warehouseId,
  );
  const hasInvoiceableLines = (order?.lines ?? []).some((line) =>
    line.productId
      ? Math.max(0, (line.receivedQuantity ?? 0) - (line.damagedQuantity ?? 0)) > 0
      : line.quantity > 0,
  );

  const expectedDateForm = useForm({
    defaultValues: { expectedDate: '' } as PurchaseOrderExpectedDateValues,
    validators: { onSubmit: purchaseOrderExpectedDateSchema },
    onSubmit: async ({ value }) => {
      setSaveError('');
      try {
        await updateMutation.mutateAsync({ id: order?.id ?? '', expectedDate: value.expectedDate });
        setEditingExpectedDate(false);
      } catch (error) {
        const result = applyServerErrors(expectedDateForm, error);
        setSaveError(resolveServerErrorMessage(result, 'No se pudo actualizar la fecha esperada.'));
      }
    },
  });

  const expectedDate = useStore(expectedDateForm.store, (state) => state.values.expectedDate);

  useEffect(() => {
    if (!editingExpectedDate) {
      expectedDateForm.reset(
        { expectedDate: order?.expectedDate ? toDateInput(order.expectedDate) : '' },
        { keepDefaultValues: true },
      );
    }
  }, [order?.id, order?.expectedDate, editingExpectedDate, expectedDateForm]);

  useEffect(() => {
    if (!id) return;
    const pending = readPendingReceipt(id);
    setPendingReceipt(pending);
    setQuantities(pending?.values ?? {});
    setDispatchGuide(pending?.dispatchGuide ?? emptyDispatchGuide());
    setReceiptOpen(!!pending);
    setReceiptError(null);
  }, [id]);

  if (isLoading)
    return <div className="p-6 text-sm text-text-secondary">{t('common.loading')}</div>;
  if (!order) return <div className="p-6 text-sm text-text-secondary">{t('common.noResults')}</div>;

  const handleCancelExpectedDate = () => {
    expectedDateForm.reset(
      { expectedDate: order.expectedDate ? toDateInput(order.expectedDate) : '' },
      { keepDefaultValues: true },
    );
    setEditingExpectedDate(false);
  };

  const clearPendingReceipt = () => {
    localStorage.removeItem(pendingReceiptKey(order.id));
    setPendingReceipt(null);
  };

  const buildReceiptLines = () => {
    const lines: ReceivePurchaseOrderInput['lines'] = [];
    const values: ReceiptValues = {};
    for (const line of receivableLines) {
      if (remainingFor(line) <= 0) continue;
      const value = receiptValue(quantities[line.lineId]);
      const quantity = parseDecimal(value.quantity);
      if (!quantity.normalized) continue;
      if (!validDecimal(quantity.normalized, quantity.value, Number.EPSILON)) {
        setReceiptError(t('purchasing.receiptInvalid'));
        return null;
      }
      if (quantity.value > remainingFor(line)) {
        setReceiptError(t('purchasing.receiptExcess'));
        return null;
      }
      const damaged = parseDecimal(value.damagedQuantity);
      if (
        damaged.normalized &&
        (!validDecimal(damaged.normalized, damaged.value, 0) || damaged.value > quantity.value)
      ) {
        setReceiptError(t('purchasing.receiptDamagedInvalid'));
        return null;
      }
      const unitCost = parseDecimal(value.unitCost);
      if (
        unitCost.normalized &&
        !validDecimal(unitCost.normalized, unitCost.value, Number.EPSILON)
      ) {
        setReceiptError(t('purchasing.receiptUnitCostInvalid'));
        return null;
      }
      const lotNumber = value.lotNumber?.trim() ?? '';
      const serialNumber = value.serialNumber?.trim() ?? '';
      if (
        (lotNumber && !REFERENCE_PATTERN.test(lotNumber)) ||
        (serialNumber && !REFERENCE_PATTERN.test(serialNumber))
      ) {
        setReceiptError(t('purchasing.receiptReferenceInvalid'));
        return null;
      }
      values[line.lineId] = {
        quantity: quantity.normalized,
        damagedQuantity: damaged.normalized,
        unitCost: unitCost.normalized,
        lotNumber,
        serialNumber,
        expirationDate: value.expirationDate ?? '',
      };
      lines.push({
        lineId: line.lineId,
        productId: line.productId,
        warehouseId: line.warehouseId,
        quantity: quantity.value,
        ...(damaged.normalized ? { damagedQuantity: damaged.value } : {}),
        ...(unitCost.normalized ? { unitCost: unitCost.value } : {}),
        ...(lotNumber ? { lotNumber } : {}),
        ...(serialNumber ? { serialNumber } : {}),
        ...(value.expirationDate ? { expirationDate: value.expirationDate } : {}),
      });
    }
    if (!lines.length) {
      setReceiptError(t('purchasing.receiptRequired'));
      return null;
    }
    return { lines, values };
  };

  const buildDispatchGuide = ():
    | NonNullable<ReceivePurchaseOrderInput['dispatchGuide']>
    | undefined => {
    if (!dispatchGuide.number.trim()) return undefined;
    const issuedAt = dispatchGuide.issuedAt
      ? new Date(`${dispatchGuide.issuedAt}T00:00:00.000Z`).toISOString()
      : new Date().toISOString();
    return {
      type: dispatchGuide.type,
      number: dispatchGuide.number.trim(),
      country: dispatchGuide.country.trim().toUpperCase(),
      issuedAt,
      note: dispatchGuide.note.trim(),
    };
  };

  const sendReceipt = async (payload: PendingReceipt) => {
    try {
      await receiveMutation.mutateAsync({
        id: order.id,
        operationId: payload.operationId,
        dispatchGuide: payload.dispatchGuide,
        lines: payload.lines,
      });
      clearPendingReceipt();
      setReceiptOpen(false);
      setQuantities({});
      setReceiptError(null);
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (!status || status >= 500) {
        localStorage.setItem(pendingReceiptKey(order.id), JSON.stringify(payload));
        setPendingReceipt(payload);
        setQuantities(payload.values);
        setReceiptError(null);
        return;
      }
      const message = axios.isAxiosError(error) ? error.response?.data?.message : null;
      setReceiptError(typeof message === 'string' ? message : t('common.error'));
    }
  };

  const handleApprove = () => approveMutation.mutate(order.id);
  const handleIssue = () => issueMutation.mutate({ id: order.id, status: 'issued' });
  const handleMarkInTransit = () => markInTransitMutation.mutate(order.id);
  const updateReceiptValue = (lineId: string, field: keyof ReceiptValue, value: string) => {
    setQuantities((current) => ({
      ...current,
      [lineId]: { ...receiptValue(current[lineId]), [field]: value },
    }));
  };
  const handleOpenReceipt = () => {
    setReceiptError(null);
    setReceiptOpen(true);
  };
  const handleConfirmReceipt = () => {
    const built = buildReceiptLines();
    if (!built) return;
    setReceiptError(null);
    void sendReceipt({
      operationId: crypto.randomUUID(),
      dispatchGuide: buildDispatchGuide(),
      lines: built.lines,
      values: built.values,
    });
  };
  const handleRetryReceipt = () => {
    if (pendingReceipt) void sendReceipt(pendingReceipt);
  };
  const handleCancelReceipt = () => {
    if (pendingReceipt) return;
    setReceiptOpen(false);
    setReceiptError(null);
  };
  const handleCompleteReceive = () => completeReceiveMutation.mutate(order.id);
  const handleDelete = async () => {
    await deleteMutation.mutateAsync(order.id);
    navigate('/purchasing');
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/purchasing')}
            className="text-sm text-text-secondary hover:text-text-primary"
          >
            &larr; {t('purchasing.orders')}
          </button>
          <h1 className="text-lg font-bold text-text-primary">{order.documentId}</h1>
          <DocumentStateBadge status={order.status as any} size="sm" />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleDelete}
            className="rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:text-error"
          >
            {t('common.delete')}
          </button>
        </div>
      </div>
      <nav aria-label={t('purchasing.orderProgress')} className="border-b border-border px-6 py-3">
        <ol className="flex items-center gap-2">
          {orderSteps.map((step, index) => {
            const active = index === currentStep(order.status);
            const done = index < currentStep(order.status);
            return (
              <li
                key={step}
                aria-current={active ? 'step' : undefined}
                data-state={done ? 'done' : active ? 'current' : 'upcoming'}
                className={`flex items-center gap-2 text-xs ${done ? 'text-success' : active ? 'font-medium text-accent' : 'text-text-secondary'}`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current">
                  {index + 1}
                </span>
                <span>{t(`purchasing.steps.${step}`)}</span>
                {index < orderSteps.length - 1 && (
                  <span aria-hidden="true" className="ml-2 text-border">
                    —
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="flex-1 overflow-auto p-6">
        <div className="mb-6 grid grid-cols-2 gap-4 rounded-xl border border-border bg-surface p-4">
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.vendor')}</span>
            <p className="text-sm font-medium text-text-primary">
              {order.vendorName || order.vendorId}
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-secondary">{t('purchasing.expectedDate')}</span>
              {!editingExpectedDate && (
                <button
                  type="button"
                  onClick={() => setEditingExpectedDate(true)}
                  className="text-xs text-accent hover:underline"
                >
                  {t('common.edit')}
                </button>
              )}
            </div>
            {editingExpectedDate ? (
              <div className="mt-1 flex items-center gap-2">
                <div className="w-40">
                  <FormInput
                    form={expectedDateForm}
                    name="expectedDate"
                    ariaLabel={t('purchasing.expectedDate')}
                    type="date"
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void expectedDateForm.handleSubmit()}
                  disabled={!expectedDate || updateMutation.isPending}
                  className="rounded-lg bg-accent px-2 py-1 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
                >
                  {updateMutation.isPending ? t('common.loading') : t('common.save')}
                </button>
                <button
                  type="button"
                  onClick={handleCancelExpectedDate}
                  className="rounded-lg border border-border px-2 py-1 text-xs text-text-secondary hover:text-text-primary"
                >
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <p className="text-sm font-medium text-text-primary">
                {order.expectedDate ? new Date(order.expectedDate).toLocaleDateString() : '-'}
              </p>
            )}
            {saveError && (
              <p role="alert" className="mt-1 text-xs text-error">
                {saveError}
              </p>
            )}
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.issueDate')}</span>
            <p className="text-sm font-medium text-text-primary">
              {order.issueDate ? toDateInput(order.issueDate) : '-'}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.supplierTaxId')}</span>
            <p className="text-sm font-medium text-text-primary">
              {[order.supplierTaxIdCountry, order.supplierTaxIdType, order.supplierTaxIdValue]
                .filter(Boolean)
                .join('-') || '-'}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">
              {t('purchasing.supplierFiscalCondition')}
            </span>
            <p className="text-sm font-medium text-text-primary">
              {order.supplierFiscalCondition || '-'}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.paymentTerms')}</span>
            <p className="text-sm font-medium text-text-primary">{order.paymentTerms || '-'}</p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">
              {t('purchasing.supplierQuoteReference')}
            </span>
            <p className="text-sm font-medium text-text-primary">
              {order.supplierQuoteReference || '-'}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('sales.pos.subtotal')}</span>
            <p className="text-sm font-medium text-text-primary">
              {formatMoney(order.subtotal, order.currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">
              {t('purchasing.globalDiscountRate')}
            </span>
            <p className="text-sm font-medium text-text-primary">
              {formatNumber(order.globalDiscountRate ?? 0, 2)}%
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">
              {t('purchasing.globalDiscountAmount')}
            </span>
            <p className="text-sm font-medium text-text-primary">
              -{formatMoney(order.globalDiscountAmount ?? 0, order.currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('localization.taxes')}</span>
            <p className="text-sm font-medium text-text-primary">
              {formatMoney(order.taxAmount, order.currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.withholdingAmount')}</span>
            <p className="text-sm font-medium text-text-primary">
              -{formatMoney(order.withholdingAmount ?? 0, order.currency)}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('sales.pos.total')}</span>
            <p className="text-sm font-bold text-text-primary">
              {formatMoney(order.total, order.currency)}
            </p>
          </div>
          {(order.baseCurrency || order.baseTotal != null) && (
            <div>
              <span className="text-xs text-text-secondary">{t('purchasing.baseTotal')}</span>
              <p className="text-sm font-medium text-text-primary">
                {formatMoney(order.baseTotal ?? 0, order.baseCurrency)}
              </p>
            </div>
          )}
          {order.exchangeRate != null && (
            <div>
              <span className="text-xs text-text-secondary">{t('purchasing.manualRate')}</span>
              <p className="text-sm font-medium text-text-primary">
                {formatRate(order.exchangeRate)}
              </p>
            </div>
          )}
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.notes')}</span>
            <p className="text-sm text-text-primary">{order.notes || '-'}</p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.supplierNotes')}</span>
            <p className="text-sm text-text-primary">{order.supplierNotes || '-'}</p>
          </div>
          <div>
            <span className="text-xs text-text-secondary">{t('purchasing.internalNotes')}</span>
            <p className="text-sm text-text-primary">{order.internalNotes || '-'}</p>
          </div>
        </div>

        {!!order.lines?.length && (
          <div className="mb-6 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] table-fixed text-sm">
              <colgroup>
                <col className="w-[46%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[15%]" />
              </colgroup>
              <thead className="bg-surface text-xs font-medium text-text-secondary">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left">
                    {t('purchasing.items')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    {t('purchasing.ordered')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    {t('purchasing.received')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    {t('purchasing.pending')}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    {t('purchasing.costPerUnit')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-text-primary">
                {order.lines.map((line) => (
                  <tr key={line.lineId}>
                    <td className="px-4 py-2 align-middle">{line.description}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{line.quantity}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {line.receivedQuantity ?? 0}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{remainingFor(line)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatMoney(line.unitPrice, order.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {receiptOpen && (
          <div
            role="region"
            aria-label={t('purchasing.receiptTitle')}
            className="mb-6 rounded-xl border border-border bg-surface p-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text-primary">
                {t('purchasing.receiptTitle')}
              </h2>
              <span className="text-xs text-text-secondary">
                {t('purchasing.receiptCurrency')}:{' '}
                <span className="font-medium text-text-primary">{order.currency}</span>
              </span>
            </div>
            <fieldset
              className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-border p-3 md:grid-cols-5"
              disabled={!!pendingReceipt || receiveMutation.isPending}
            >
              <legend className="px-1 text-xs font-medium text-text-secondary">
                {t('purchasing.dispatchGuideTitle')}
              </legend>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="receipt-dispatch-guide-type"
                  className="text-xs text-text-secondary"
                >
                  {t('purchasing.dispatchGuideType')}
                </label>
                <select
                  id="receipt-dispatch-guide-type"
                  value={dispatchGuide.type}
                  onChange={(event) =>
                    setDispatchGuide((current) => ({ ...current, type: event.target.value }))
                  }
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none"
                >
                  {(['guide', 'invoice', 'remission', 'waybill'] as const).map((type) => (
                    <option key={type} value={type}>
                      {t(`purchasing.dispatchGuideTypes.${type}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="receipt-dispatch-guide-number"
                  className="text-xs text-text-secondary"
                >
                  {t('purchasing.dispatchGuideNumber')}
                </label>
                <input
                  id="receipt-dispatch-guide-number"
                  value={dispatchGuide.number}
                  maxLength={40}
                  onChange={(event) =>
                    setDispatchGuide((current) => ({ ...current, number: event.target.value }))
                  }
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="receipt-dispatch-guide-country"
                  className="text-xs text-text-secondary"
                >
                  {t('purchasing.dispatchGuideCountry')}
                </label>
                <input
                  id="receipt-dispatch-guide-country"
                  value={dispatchGuide.country}
                  maxLength={2}
                  onChange={(event) =>
                    setDispatchGuide((current) => ({ ...current, country: event.target.value }))
                  }
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-sm uppercase text-text-primary focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="receipt-dispatch-guide-issued-at"
                  className="text-xs text-text-secondary"
                >
                  {t('purchasing.dispatchGuideIssuedAt')}
                </label>
                <input
                  id="receipt-dispatch-guide-issued-at"
                  type="date"
                  value={dispatchGuide.issuedAt}
                  onChange={(event) =>
                    setDispatchGuide((current) => ({ ...current, issuedAt: event.target.value }))
                  }
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="receipt-dispatch-guide-note"
                  className="text-xs text-text-secondary"
                >
                  {t('purchasing.dispatchGuideNote')}
                </label>
                <input
                  id="receipt-dispatch-guide-note"
                  value={dispatchGuide.note}
                  maxLength={140}
                  onChange={(event) =>
                    setDispatchGuide((current) => ({ ...current, note: event.target.value }))
                  }
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none"
                />
              </div>
            </fieldset>
            <div className="grid gap-3">
              {receivableLines
                .filter((line) => remainingFor(line) > 0)
                .map((line) => {
                  const value = receiptValue(quantities[line.lineId]);
                  return (
                    <div key={line.lineId} className="rounded-lg border border-border p-3">
                      <div className="grid grid-cols-[1fr_7rem_7rem_7rem_6rem] items-center gap-3">
                        <span className="text-sm text-text-primary">{line.description}</span>
                        <label className="sr-only" htmlFor={`receipt-${line.lineId}`}>
                          {t('purchasing.receivedQuantity')} · {line.description}
                        </label>
                        <input
                          id={`receipt-${line.lineId}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.0001"
                          value={value.quantity}
                          disabled={!!pendingReceipt || receiveMutation.isPending}
                          onChange={(event) =>
                            updateReceiptValue(line.lineId, 'quantity', event.target.value)
                          }
                          className="rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                        />
                        <label className="sr-only" htmlFor={`receipt-damaged-${line.lineId}`}>
                          {t('purchasing.damagedQuantity')} · {line.description}
                        </label>
                        <input
                          id={`receipt-damaged-${line.lineId}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.0001"
                          value={value.damagedQuantity}
                          disabled={!!pendingReceipt || receiveMutation.isPending}
                          onChange={(event) =>
                            updateReceiptValue(line.lineId, 'damagedQuantity', event.target.value)
                          }
                          className="rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                        />
                        <label className="sr-only" htmlFor={`receipt-cost-${line.lineId}`}>
                          {t('purchasing.receiptUnitCost')} · {line.description}
                        </label>
                        <input
                          id={`receipt-cost-${line.lineId}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.0001"
                          value={value.unitCost}
                          disabled={!!pendingReceipt || receiveMutation.isPending}
                          onChange={(event) =>
                            updateReceiptValue(line.lineId, 'unitCost', event.target.value)
                          }
                          className="rounded-lg border border-border bg-surface px-2 py-1 text-right text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                        />
                        <span className="text-right text-xs text-text-secondary">
                          {remainingFor(line)} {t('purchasing.units')}
                        </span>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-text-secondary">
                            {t('purchasing.receiptLotNumber')}
                          </span>
                          <input
                            id={`receipt-lot-${line.lineId}`}
                            type="text"
                            maxLength={64}
                            value={value.lotNumber}
                            disabled={!!pendingReceipt || receiveMutation.isPending}
                            onChange={(event) =>
                              updateReceiptValue(line.lineId, 'lotNumber', event.target.value)
                            }
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-text-secondary">
                            {t('purchasing.receiptSerialNumber')}
                          </span>
                          <input
                            id={`receipt-serial-${line.lineId}`}
                            type="text"
                            maxLength={64}
                            value={value.serialNumber}
                            disabled={!!pendingReceipt || receiveMutation.isPending}
                            onChange={(event) =>
                              updateReceiptValue(line.lineId, 'serialNumber', event.target.value)
                            }
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-xs text-text-secondary">
                            {t('purchasing.receiptExpirationDate')}
                          </span>
                          <input
                            id={`receipt-expiration-${line.lineId}`}
                            type="date"
                            value={value.expirationDate}
                            disabled={!!pendingReceipt || receiveMutation.isPending}
                            onChange={(event) =>
                              updateReceiptValue(line.lineId, 'expirationDate', event.target.value)
                            }
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-text-primary focus:border-accent focus:outline-none disabled:opacity-60"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
            </div>
            {receiptError && (
              <p role="alert" className="mt-3 rounded-lg bg-error/10 px-3 py-2 text-xs text-error">
                {receiptError}
              </p>
            )}
            <div className="mt-4 flex gap-2">
              {pendingReceipt ? (
                <button
                  type="button"
                  onClick={handleRetryReceipt}
                  disabled={receiveMutation.isPending}
                  className="rounded-lg bg-info/10 px-4 py-2 text-sm font-medium text-info hover:bg-info/20 disabled:opacity-50"
                >
                  {t('purchasing.retryReceipt')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmReceipt}
                  disabled={receiveMutation.isPending}
                  className="rounded-lg bg-info/10 px-4 py-2 text-sm font-medium text-info hover:bg-info/20 disabled:opacity-50"
                >
                  {t('purchasing.confirmReceipt')}
                </button>
              )}
              <button
                type="button"
                onClick={handleCancelReceipt}
                disabled={!!pendingReceipt || receiveMutation.isPending}
                className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}

        {!receivableLines.length && (order.lines ?? []).length > 0 && (
          <p
            role="status"
            className="mb-6 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-text-secondary"
          >
            {t('purchasing.receiptUnavailable')}
          </p>
        )}

        <div className="mb-6 flex gap-2">
          {(order.status === 'draft' || order.status === 'pending') && (
            <button
              onClick={handleIssue}
              disabled={issueMutation.isPending}
              className="rounded-lg border border-accent px-4 py-2 text-sm font-medium text-accent hover:bg-accent/10 disabled:opacity-50"
            >
              {t('purchasing.issueOrder')}
            </button>
          )}
          {(order.status === 'issued' || order.status === 'pending') && (
            <button
              onClick={handleApprove}
              disabled={approveMutation.isPending}
              className="rounded-lg bg-success/10 px-4 py-2 text-sm font-medium text-success hover:bg-success/20 disabled:opacity-50"
            >
              {t('document.actions.approve')}
            </button>
          )}
          {hasInvoiceableLines &&
            ['approved', 'in_transit', 'partial', 'received'].includes(order.status) && (
              <button
                type="button"
                onClick={() => navigate(`/purchasing/invoices/new?order=${order.id}`)}
                className="rounded-lg border border-accent px-4 py-2 text-sm font-medium text-accent hover:bg-accent/10"
              >
                Registrar factura
              </button>
            )}
          {order.status === 'approved' && !receiptOpen && !pendingReceipt && (
            <button
              onClick={handleMarkInTransit}
              disabled={markInTransitMutation.isPending}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
            >
              {t('purchasing.markInTransit')}
            </button>
          )}
          {receivableLines.length > 0 &&
            (order.status === 'approved' ||
              order.status === 'in_transit' ||
              order.status === 'partial') &&
            !receiptOpen &&
            !pendingReceipt && (
              <button
                onClick={handleOpenReceipt}
                disabled={receiveMutation.isPending}
                className="rounded-lg bg-info/10 px-4 py-2 text-sm font-medium text-info hover:bg-info/20 disabled:opacity-50"
              >
                {t('document.actions.receive')}
              </button>
            )}
          {receivableLines.length > 0 && order.status === 'partial' && !receiptOpen && (
            <button
              onClick={handleCompleteReceive}
              disabled={completeReceiveMutation.isPending}
              className="rounded-lg bg-info/10 px-4 py-2 text-sm font-medium text-info hover:bg-info/20 disabled:opacity-50"
            >
              {t('document.actions.complete')}
            </button>
          )}
        </div>

        <DocumentTimeline
          entries={[
            {
              fromStatus: null,
              toStatus: order.status as any,
              timestamp: order.createdAt,
              userId: 'system',
              userName: 'System',
            },
          ]}
        />
      </div>
    </div>
  );
}
