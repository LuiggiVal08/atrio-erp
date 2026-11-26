import { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, CreditCard, Landmark, Plus, Smartphone, Trash2, Wallet } from 'lucide-react';
import { usePosStore, usePosTotals, type PaymentMethod } from '../store/pos-store';
import type { PaymentAllocationInput } from '../hooks/usePosCheckout';
import {
  DESTINATION_FOR_METHOD,
  PAYMENT_METHODS,
  createPaymentRow,
  paymentBaseAmount,
  paymentIgtfAmount,
  paymentSurchargeBaseAmount,
  splitReceivedAmount,
  summarizePayments,
  type PaymentDestinationType,
  type PaymentDraft,
} from '../lib/payment';
import { BaseAmount } from '../components/BaseAmount';
import { formatMoney } from '../lib/format';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import {
  usePaymentMethods,
  type PaymentMethod as CatalogPaymentMethod,
  type PaymentMethodType,
} from '@/modules/cash/hooks/usePaymentMethods';

interface Props {
  onConfirm: (
    allocations: PaymentAllocationInput[],
    change: number,
    changeCurrency: string,
    baseAmounts: { total: number; surcharge: number; change: number },
  ) => void;
  onCancel: () => void;
  isProcessing: boolean;
}

const API_METHOD: Record<PaymentMethod, string> = {
  CASH: 'cash',
  CARD: 'card',
  TRANSFER: 'transfer',
  MOBILE_PAYMENT: 'mobile_payment',
  POINT: 'point',
  WALLET: 'digital',
};

const METHOD_ICONS: Record<PaymentMethod, typeof Banknote> = {
  CASH: Banknote,
  CARD: CreditCard,
  TRANSFER: Landmark,
  MOBILE_PAYMENT: Smartphone,
  POINT: Landmark,
  WALLET: Wallet,
};

const METHOD_FOR_CATALOG_TYPE: Record<PaymentMethodType, PaymentMethod> = {
  CASH: 'CASH',
  TRANSFER: 'TRANSFER',
  CARD_POS: 'CARD',
  DIGITAL: 'WALLET',
  OTHER: 'CASH',
};

const METHOD_ICONS_BY_TYPE: Record<PaymentMethodType, typeof Banknote> = {
  CASH: Banknote,
  TRANSFER: Landmark,
  CARD_POS: CreditCard,
  DIGITAL: Smartphone,
  OTHER: Wallet,
};

const METHODS_WITH_REFERENCE: PaymentMethod[] = ['TRANSFER', 'MOBILE_PAYMENT', 'WALLET'];

const formatPercent = (rate: number) => `${Number((rate * 100).toFixed(2))} %`;

interface RegisteredRateOption {
  id: string;
  rate: number;
  label: string;
}

export function PaymentForm({ onConfirm, onCancel, isProcessing }: Props) {
  const { locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const pricing = usePricingCurrency().data;
  const documentCurrency = normalizeCurrency(pricing?.baseCurrency, baseCurrency);
  const { baseTotal } = usePosTotals();
  const [rows, setRows] = useState<PaymentDraft[]>(() => [
    createPaymentRow('CASH', baseTotal.toFixed(2), documentCurrency),
  ]);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [changeCurrencyCode, setChangeCurrencyCode] = useState(documentCurrency);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const catalogInitializedRef = useRef(false);
  const { data: rates = [] } = useCurrencyRates();
  const { data: bankAccounts = [] } = useBankAccounts();
  const { data: wallets = [] } = useWallets();
  const { data: catalogMethods = [] } = usePaymentMethods();
  const setPaymentContext = usePosStore((state) => state.setPaymentContext);
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const activeMethods = catalogMethods.filter((method) => method.isActive);
  const catalogMethodFor = (row: PaymentDraft): CatalogPaymentMethod | undefined =>
    activeMethods.find((method) => method.id === row.paymentMethodId);

  const surchargeRows = useMemo(
    () =>
      rows.map((row) =>
        splitReceivedAmount(Number(row.amount) || 0, catalogMethodFor(row)?.commissionRate ?? 0),
      ),
    [rows, activeMethods],
  );
  const surchargeTotal = rows.reduce(
    (sum, row) => sum + paymentSurchargeBaseAmount(row, catalogMethodFor(row)?.commissionRate ?? 0),
    0,
  );
  const grandTotal = baseTotal + surchargeTotal;

  const rateOptions = (currency: string): RegisteredRateOption[] => {
    const normalized = normalizeCurrency(currency);
    const base = normalizeCurrency(baseCurrency);
    if (normalized === base) return [];
    return rates
      .filter((rate) => Number(rate.rate) > 0)
      .map((rate) => {
        const from = normalizeCurrency(rate.fromCurrency);
        const to = normalizeCurrency(rate.toCurrency);
        if (from === normalized && to === base) {
          return { id: rate.id, rate: Number(rate.rate), label: `${Number(rate.rate).toFixed(2)} · ${from}/${to}` };
        }
        if (from === base && to === normalized) {
          return { id: rate.id, rate: 1 / Number(rate.rate), label: `${(1 / Number(rate.rate)).toFixed(2)} · ${normalized}/${base} (inversa)` };
        }
        return null;
      })
      .filter((option): option is RegisteredRateOption => option !== null);
  };

  const findRegisteredRate = (currency: string): { rate: string; id?: string } => {
    const normalized = normalizeCurrency(currency);
    if (normalized === normalizeCurrency(baseCurrency)) return { rate: '1' };
    const option = rateOptions(currency)[0];
    return option ? { rate: String(option.rate), id: option.id } : { rate: '' };
  };

  const documentToBaseRate = 1;
  const baseSurchargeTotal = surchargeTotal;
  const summary = summarizePayments(rows, grandTotal, baseCurrency, documentCurrency, documentToBaseRate);

  const catalogPatch =
 (row: PaymentDraft, method: CatalogPaymentMethod): Partial<PaymentDraft> => {
    const kind = METHOD_FOR_CATALOG_TYPE[method.type] ?? row.method;
    const destinationType = method.destinationType ?? DESTINATION_FOR_METHOD[kind];
    const destinationId =
      destinationType === 'BANK_ACCOUNT'
        ? method.defaultAccountId ?? ''
        : destinationType === 'WALLET'
          ? method.defaultWalletId ?? ''
          : '';
    const destinationCurrency =
      destinationType === 'BANK_ACCOUNT'
        ? bankAccounts.find((account) => account.id === destinationId)?.currency
        : destinationType === 'WALLET'
          ? wallets.find((wallet) => wallet.id === destinationId)?.currency
          : undefined;
    const currency = normalizeCurrency(destinationCurrency || documentCurrency);
    const registered = findRegisteredRate(currency);

    return {
      method: kind,
      paymentMethodId: method.id,
      currency,
      exchangeRate: registered.rate || '1',
      registeredRate: registered.rate || '1',
      currencyRateId: registered.id,
      rateReason: '',
      destinationType,
      destinationId,
    };
  };

  const applyCatalogMethod = (row: PaymentDraft, method: CatalogPaymentMethod) => {
    updateRow(row.id, catalogPatch(row, method));
  };

  const destinationCurrencyForRow = (row: PaymentDraft) => {
    if (row.destinationType === 'BANK_ACCOUNT') {
      return bankAccounts.find((account) => account.id === row.destinationId)?.currency;
    }
    if (row.destinationType === 'WALLET') {
      return wallets.find((wallet) => wallet.id === row.destinationId)?.currency;
    }
    return undefined;
  };

  const currencyOptionsForRow = (row: PaymentDraft) => {
    const destinationCurrency = destinationCurrencyForRow(row);
    if (!destinationCurrency) return currencyOptions;
    const allowed = normalizeCurrency(destinationCurrency);
    const filtered = currencyOptions.filter((option) => normalizeCurrency(option.value) === allowed);
    return filtered.length > 0 ? filtered : currencyOptions;
  };

  useEffect(() => {
    if (catalogInitializedRef.current || activeMethods.length === 0) return;
    catalogInitializedRef.current = true;
    const initial = activeMethods.find((method) => method.type === 'CASH') ?? activeMethods[0];
    setRows((current) =>
      current.map((row) => (row.paymentMethodId ? row : { ...row, ...catalogPatch(row, initial) })),
    );
  }, [activeMethods]);

  const changeRateFromBase = (currency: string): number => {
    const target = normalizeCurrency(currency);
    const base = normalizeCurrency(baseCurrency);
    if (target === base) return 1;
    for (const rate of rates) {
      const from = normalizeCurrency(rate.fromCurrency);
      const to = normalizeCurrency(rate.toCurrency);
      const value = Number(rate.rate);
      if (!(value > 0)) continue;
      if (from === base && to === target) return value;
      if (from === target && to === base) return 1 / value;
    }
    return 1;
  };

  const changeRateFromDocument = (currency: string): number => {
    const target = normalizeCurrency(currency);
    if (target === normalizeCurrency(documentCurrency)) return 1;
    return changeRateFromBase(target);
  };

  useEffect(() => {
    const registered = findRegisteredRate(documentCurrency);
    setRows((current) => current.map((row) => ({
      ...row,
      currency: documentCurrency,
      exchangeRate: registered.rate || '1',
      registeredRate: registered.rate || '1',
      currencyRateId: registered.id,
    })));
    setChangeCurrencyCode(documentCurrency);
  }, [documentCurrency]);

  useEffect(() => {
    setRows((current) => current.map((row) => {
      const registered = findRegisteredRate(row.currency);
      if (!registered.rate || row.exchangeRate !== row.registeredRate) return row;
      return {
        ...row,
        exchangeRate: registered.rate,
        registeredRate: registered.rate,
        currencyRateId: registered.id,
      };
    }));
  }, [baseCurrency, rates]);

  useEffect(() => {
    const first = rows[0];
    setPaymentContext({
      paymentMethodId: first?.paymentMethodId ?? null,
      currencyRateId: first?.currencyRateId ?? null,
      surcharge: surchargeTotal,
    });
  }, [rows, surchargeTotal, setPaymentContext]);

  const destinationOptions = (type: PaymentDestinationType, currency: string) => {
    const normalized = normalizeCurrency(currency);
    if (type === 'BANK_ACCOUNT') {
      return bankAccounts
        .filter((account) => normalizeCurrency(account.currency) === normalized)
        .map((account) => ({ value: account.id, label: `${account.bankName} · ${account.accountNumber}` }));
    }
    if (type === 'WALLET') {
      return wallets
        .filter((wallet) => normalizeCurrency(wallet.currency) === normalized)
        .map((wallet) => ({ value: wallet.id, label: wallet.name }));
    }
    return [];
  };

  const destinationValid = rows.every(
    (row) => row.destinationType === 'CASH_DRAWER' || !!row.destinationId,
  );
  const reasonValid = rows.every(
    (row) => row.rateReason.trim() || Number(row.exchangeRate) === Number(row.registeredRate),
  );
  const canConfirm = summary.valid && destinationValid && reasonValid && !isProcessing;

  useEffect(() => {
    firstInputRef.current?.focus();
    firstInputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!lastAddedId) return;
    const input = inputRefs.current[lastAddedId];
    input?.focus();
    input?.select();
    setLastAddedId(null);
  }, [lastAddedId, rows.length]);

  const updateRow = (id: string, patch: Partial<PaymentDraft>) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const changeCurrency = (row: PaymentDraft, currency: string) => {
    const registered = findRegisteredRate(currency);
    const rate = registered.rate || '1';
    updateRow(row.id, {
      currency,
      exchangeRate: rate,
      registeredRate: rate,
      currencyRateId: registered.id,
      rateReason: '',
      destinationId: '',
    });
  };

  const changeDestination = (row: PaymentDraft, destinationId: string) => {
    const destinationCurrency =
      row.destinationType === 'BANK_ACCOUNT'
        ? bankAccounts.find((account) => account.id === destinationId)?.currency
        : row.destinationType === 'WALLET'
          ? wallets.find((wallet) => wallet.id === destinationId)?.currency
          : undefined;
    if (!destinationCurrency) {
      updateRow(row.id, { destinationId });
      return;
    }
    const currency = normalizeCurrency(destinationCurrency);
    const registered = findRegisteredRate(currency);
    updateRow(row.id, {
      destinationId,
      currency,
      exchangeRate: registered.rate || '1',
      registeredRate: registered.rate || '1',
      currencyRateId: registered.id,
      rateReason: '',
    });
  };

  const changeMethod = (row: PaymentDraft, method: PaymentMethod) => {
    updateRow(row.id, {
      method,
      paymentMethodId: undefined,
      destinationType: DESTINATION_FOR_METHOD[method],
      destinationId: '',
    });
  };

  const selectCatalogMethod = (row: PaymentDraft, methodId: string) => {
    const selected = activeMethods.find((method) => method.id === methodId);
    if (!selected) {
      updateRow(row.id, { paymentMethodId: undefined });
      return;
    }
    applyCatalogMethod(row, selected);
  };

  const selectRegisteredRate = (row: PaymentDraft, rateId: string) => {
    const option = rateOptions(row.currency).find((rate) => rate.id === rateId);
    if (!option) return;
    const rate = String(option.rate);
    updateRow(row.id, {
      exchangeRate: rate,
      registeredRate: rate,
      currencyRateId: option.id,
      rateReason: '',
    });
  };

  const addRow = () => {
    const remaining = summarizePayments(rows, grandTotal, baseCurrency, documentCurrency, documentToBaseRate).remaining;
    const registered = findRegisteredRate(baseCurrency);
    const row = createPaymentRow(
      'CASH',
      remaining > 0 ? remaining.toFixed(2) : '',
      baseCurrency,
      registered.rate || '1',
    );
    row.currencyRateId = registered.id;
    setRows((current) => [...current, row]);
    setLastAddedId(row.id);
  };

  const removeRow = (id: string) => {
    setRows((current) => (current.length === 1 ? current : current.filter((row) => row.id !== id)));
  };

  const confirm = () => {
    if (!canConfirm) return;
    onConfirm(
      rows.map((row, index) => ({
        method: API_METHOD[row.method],
        amount: surchargeRows[index].base,
        currency: normalizeCurrency(row.currency),
        exchangeRate: Number(row.exchangeRate) || 1,
        currencyRateId: row.currencyRateId,
        paymentMethodId: row.paymentMethodId,
        destinationType: row.destinationType,
        destinationId: row.destinationId || undefined,
        rateReason: row.rateReason.trim() || undefined,
        bankName: row.bankName.trim() || undefined,
        reference: row.reference.trim() || undefined,
        details: row.details.trim() || undefined,
      })),
      summary.change,
      normalizeCurrency(changeCurrencyCode),
      {
        total: baseTotal,
        surcharge: baseSurchargeTotal,
        change: summary.change * changeRateFromBase(changeCurrencyCode),
      },
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    confirm();
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        {rows.map((row, index) => {
          const base = paymentBaseAmount(row);
          const igtf = paymentIgtfAmount(row, baseCurrency) / documentToBaseRate;
          const applied = Math.max(0, base / documentToBaseRate - igtf);
          const selectedMethod = catalogMethodFor(row);
          const surchargeRow = surchargeRows[index];
          const catalogOptions = selectedMethod
            ? activeMethods.filter((method) => method.type === selectedMethod.type)
            : activeMethods;
          const amount = Number(row.amount) || 0;
          const showBase = normalizeCurrency(row.currency) !== normalizeCurrency(baseCurrency) || Number(row.exchangeRate) !== 1;

          return (
            <div key={row.id} className="rounded-xl border border-border p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-text-primary">Pago {index + 1}</span>
                {rows.length > 1 && (
                  <button
                    onClick={() => removeRow(row.id)}
                    className="rounded p-1 text-text-muted hover:bg-surface-hover hover:text-error"
                    aria-label={`Eliminar pago ${index + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div
                className="mb-3 grid grid-cols-3 gap-2"
                role="group"
                aria-label={`Método del pago ${index + 1}`}
              >
                {activeMethods.length > 0
                  ? activeMethods.map((method) => {
                      const Icon = METHOD_ICONS_BY_TYPE[method.type] ?? CreditCard;
                      const selected = row.paymentMethodId === method.id;
                      return (
                        <button
                          key={method.id}
                          onClick={() => applyCatalogMethod(row, method)}
                          aria-pressed={selected}
                          className={`flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-3 text-[11px] font-medium leading-tight transition-colors ${
                            selected
                              ? 'border-accent bg-accent-alpha text-accent'
                              : 'border-border text-text-secondary hover:border-accent hover:text-text-primary'
                          }`}
                        >
                          <Icon aria-hidden className="h-5 w-5 shrink-0" />
                          <span className="w-full truncate text-center">{method.name}</span>
                        </button>
                      );
                    })
                  : PAYMENT_METHODS.map((method) => {
                      const Icon = METHOD_ICONS[method.id];
                      return (
                        <button
                          key={method.id}
                          onClick={() => changeMethod(row, method.id)}
                          aria-pressed={row.method === method.id}
                          className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-3 text-[11px] font-medium leading-tight transition-colors ${
                            row.method === method.id
                              ? 'border-accent bg-accent-alpha text-accent'
                              : 'border-border text-text-secondary hover:border-accent hover:text-text-primary'
                          }`}
                        >
                          <Icon aria-hidden className="h-5 w-5" />
                          {method.label}
                        </button>
                      );
                    })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                  Monto recibido
                  <input
                    ref={(el) => {
                      inputRefs.current[row.id] = el;
                      if (index === 0) firstInputRef.current = el;
                    }}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={row.amount}
                    onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    placeholder="0.00"
                    className="w-full min-w-0 rounded-lg border border-border-light px-2 py-2 text-sm tabular-nums text-text-primary outline-none focus:border-accent"
                  />
                </label>
                <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                  Moneda
                  <select
                    value={row.currency}
                    onChange={(e) => changeCurrency(row, e.target.value)}
                    className="w-full min-w-0 rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                  >
                    {currencyOptionsForRow(row).map((currency) => (
                      <option key={currency.value} value={currency.value}>
                        {currency.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {METHODS_WITH_REFERENCE.includes(row.method) && (
                <input
                  value={row.reference}
                  onChange={(e) => updateRow(row.id, { reference: e.target.value })}
                  placeholder="Nro. de referencia"
                  aria-label="Nro. de referencia"
                  className="mt-2 w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                />
              )}

              {showBase && amount > 0 && Number(row.exchangeRate) > 0 && (
                <p className="mt-2 text-[11px] text-text-muted">
                  Recibido: <span className="font-medium tabular-nums text-text-secondary">{formatMoney(base, baseCurrency)}</span>
                  {igtf > 0 && (
                    <>
                      {' · IGTF (3 %): '}
                      <span className="font-medium tabular-nums text-text-secondary">{formatMoney(igtf, documentCurrency)}</span>
                    </>
                  )}
                  {' · Aplica a deuda: '}
                  <span className="font-medium tabular-nums text-text-secondary">{formatMoney(applied, documentCurrency)}</span>
                </p>
              )}

              {selectedMethod && (
                <p className="mt-2 text-[11px] text-text-secondary">
                  {selectedMethod.name}
                  {surchargeRow.rate > 0 && (
                    <>
                      {' · Recargo '}
                      {formatPercent(surchargeRow.rate)}
                      {': '}
                      <span className="tabular-nums">{formatMoney(surchargeRow.surcharge, documentCurrency)}</span>
                      {' · Base '}
                      <span className="tabular-nums">{formatMoney(surchargeRow.base, documentCurrency)}</span>
                    </>
                  )}
                </p>
              )}

              <details className="mt-3 rounded-lg border border-border-light px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-text-secondary">
                  Opciones avanzadas
                </summary>
                <div className="mt-3 space-y-2">
                  {catalogOptions.length > 0 && (
                    <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                      Método registrado
                      <select
                        value={row.paymentMethodId ?? ''}
                        onChange={(event) => selectCatalogMethod(row, event.target.value)}
                        className="w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                      >
                        <option value="">Método rápido (sin cuenta por defecto)</option>
                        {catalogOptions.map((method) => (
                          <option key={method.id} value={method.id}>
                            {method.name}
                            {method.commissionRate ? ` · ${formatPercent(method.commissionRate)}` : ''}
                            {` · ${method.type}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                    Tasa
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.exchangeRate}
                      onChange={(e) => {
                        const rate = e.target.value;
                        updateRow(row.id, {
                          exchangeRate: rate,
                          currencyRateId: rate === row.registeredRate ? row.currencyRateId : undefined,
                        });
                      }}
                      className="w-full min-w-0 rounded-lg border border-border-light px-2 py-2 text-sm tabular-nums text-text-primary outline-none focus:border-accent"
                    />
                  </label>

                  {row.registeredRate && (
                    <p className="text-[11px] text-text-muted">Tasa registrada: {row.registeredRate}</p>
                  )}

                  {rateOptions(row.currency).length > 0 && (
                    <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                      Usar tasa registrada
                      <select
                        value={row.currencyRateId ?? ''}
                        onChange={(event) => selectRegisteredRate(row, event.target.value)}
                        className="w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                      >
                        <option value="">Tasa manual</option>
                        {rateOptions(row.currency).map((option) => (
                          <option key={option.id} value={option.id}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  {row.destinationType !== 'CASH_DRAWER' && (
                    <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                      {row.destinationType === 'WALLET' ? 'Billetera destino' : 'Cuenta destino'}
                      <select
                        value={row.destinationId}
                        onChange={(e) => changeDestination(row, e.target.value)}
                        className="w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                      >
                        <option value="">Selecciona destino</option>
                        {destinationOptions(row.destinationType, row.currency).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  {Number(row.exchangeRate) !== Number(row.registeredRate) && (
                    <label className="grid gap-1 text-[11px] font-medium text-text-secondary">
                      Motivo del ajuste de tasa
                      <input
                        value={row.rateReason}
                        onChange={(e) => updateRow(row.id, { rateReason: e.target.value })}
                        placeholder="Ej. tasa acordada con el cliente"
                        className="w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
                      />
                    </label>
                  )}

                </div>
              </details>
            </div>
          );
        })}

        <button
          onClick={addRow}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-light px-3 py-2 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar pago (pago mixto)
        </button>
      </div>

      <footer className="shrink-0 border-t border-border px-6 py-4">
        <div className="mb-3 space-y-1 rounded-lg bg-surface-hover px-3 py-2 text-xs">
          <div className="flex justify-between">
            <span className={summary.covered && !summary.nonCashOverpay ? 'font-medium text-success' : 'font-medium text-error'}>
              Pagado: {formatMoney(summary.applied, documentCurrency)}
            </span>
            <span className="text-text-secondary">
              Total a cobrar{' '}
              <span className="flex flex-col items-end">
                <span className="tabular-nums">{formatMoney(grandTotal, documentCurrency)}</span>
              </span>
            </span>
          </div>
          <div className="flex justify-between text-text-secondary">
            <span>Total producto</span>
            <span className="flex flex-col items-end">
              <span className="tabular-nums">{formatMoney(baseTotal, documentCurrency)}</span>
            </span>
          </div>
          {surchargeTotal > 0 && (
            <div className="flex justify-between text-text-secondary">
              <span>Recargo métodos de pago</span>
              <span className="flex flex-col items-end">
                <span className="tabular-nums">{formatMoney(surchargeTotal, documentCurrency)}</span>
              </span>
            </div>
          )}
          <div className="flex justify-between text-text-secondary">
            <span>Recibido</span>
            <span className="flex flex-col items-end">
              <span className="tabular-nums">{formatMoney(summary.paid, documentCurrency)}</span>
            </span>
          </div>
          {summary.igtf > 0 && (
            <div className="flex justify-between text-text-secondary">
              <span>IGTF estimado (3 %)</span>
              <span className="flex flex-col items-end">
                <span className="tabular-nums">{formatMoney(summary.igtf, documentCurrency)}</span>
              </span>
            </div>
          )}
          {summary.remaining > 0 && (
            <div className="flex justify-between text-error">
              <span>Falta</span>
              <span className="flex flex-col items-end">
                  <span className="font-medium tabular-nums">{formatMoney(summary.remaining, documentCurrency)}</span>
              </span>
            </div>
          )}
          {summary.valid && summary.change > 0 && (
            <div className="flex items-center justify-between gap-3 text-text-secondary">
              <span>Cambio</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Moneda del vuelto"
                  value={changeCurrencyCode}
                  onChange={(event) => setChangeCurrencyCode(normalizeCurrency(event.target.value))}
                  className="rounded border border-border bg-bg px-2 py-1 text-xs text-text-primary"
                >
                  {currencyOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <span className="flex flex-col items-end font-medium tabular-nums text-text-primary">
                  <span>{formatMoney(summary.change * changeRateFromDocument(changeCurrencyCode), changeCurrencyCode)}</span>
                  <BaseAmount amount={summary.change * changeRateFromBase(changeCurrencyCode)} />
                </span>
              </div>
            </div>
          )}
        </div>

        {!summary.rowsValid && (
          <p className="mb-3 text-xs text-error">
            Cada pago necesita un monto mayor a 0 y una tasa válida. En moneda extranjera el total debe cubrir el IGTF.
          </p>
        )}
        {summary.rowsValid && !destinationValid && (
          <p className="mb-3 text-xs text-error">
            Selecciona la cuenta o billetera donde se recibe cada pago digital.
          </p>
        )}
        {summary.rowsValid && !reasonValid && (
          <p className="mb-3 text-xs text-error">
            Justifica el motivo cuando modifies la tasa registrada.
          </p>
        )}
        {summary.rowsValid && summary.nonCashOverpay && (
          <p className="mb-3 text-xs text-error">
            Solo el efectivo puede exceder el total. Ajusta los pagos con tarjeta, transferencia o pago móvil.
          </p>
        )}

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={isProcessing}
            className="rounded-lg border border-border-light px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-hover disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={confirm}
            disabled={!canConfirm}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isProcessing ? 'Procesando...' : 'COBRAR'}
            {!isProcessing && (
              <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">Enter</kbd>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}
