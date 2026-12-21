import {
  Banknote,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuthStore } from '@/core/auth/store';
import { Drawer } from '@/core/components/Drawer';
import { useBankAccounts } from '@/modules/cash/hooks/useBankAccounts';
import { useAvailableCashDenominations } from '@/modules/cash/hooks/useCashSession';
import {
  usePaymentMethods,
  type PaymentMethod as CatalogPaymentMethod,
  type PaymentMethodType,
} from '@/modules/cash/hooks/usePaymentMethods';
import { useWallets } from '@/modules/cash/hooks/useWallets';
import {
  useEffectiveCurrencies,
  useTenantCurrencies,
} from '@/modules/localization/hooks/useCurrencyConfig';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useTaxes } from '@/modules/localization/hooks/useTaxes';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';

import type { ChangeLineInput, PaymentAllocationInput } from '../hooks/usePosCheckout';
import { usePosPricingCurrency } from '../hooks/usePosPricingCurrency';
import { formatMoney } from '../lib/format';
import {
  DESTINATION_FOR_METHOD,
  PAYMENT_METHODS,
  createPaymentRow,
  paymentBaseAmount,
  splitReceivedAmount,
  suggestCombinedChangeBreakdown,
  suggestDebtAmount,
  summarizePayments,
  type PaymentDestinationType,
  type PaymentDraft,
} from '../lib/payment';
import { usePosStore, usePosTotals, type PaymentMethod } from '../store/pos-store';

interface Props {
  onConfirm: (
    allocations: PaymentAllocationInput[],
    change: number,
    changeCurrency: string,
    baseAmounts: { total: number; surcharge: number; change: number },
    changeLines?: ChangeLineInput[],
  ) => void;
  onCancel: () => void;
  isProcessing: boolean;
}

interface ChangeLineDraft {
  id: string;
  currency: string;
  amount: string;
  denominationBreakdown: Record<string, number>;
  acceptedByCustomer: boolean;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const round6 = (value: number) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
const EPSILON = 0.01;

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
  const { branchId, documentCurrency } = usePosPricingCurrency();
  const { baseTotal } = usePosTotals();
  const documentToBaseRate = 1;
  const [rows, setRows] = useState<PaymentDraft[]>([]);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const editingSnapshotRef = useRef<PaymentDraft | null>(null);
  const editingIsNewRef = useRef(false);
  const changeCurrencyCode = documentCurrency;
  const [changeLines, setChangeLines] = useState<ChangeLineDraft[]>([]);
  const [manualAvailabilityConfirmed, setManualAvailabilityConfirmed] = useState(false);
  const [changeDrawerOpen, setChangeDrawerOpen] = useState(false);
  const session = usePosStore((state) => state.session);
  const { data: availableDenominations = [] } = useAvailableCashDenominations(session?.id);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const addPaymentButtonRef = useRef<HTMLButtonElement>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const catalogInitializedRef = useRef(false);
  const { data: rates = [] } = useCurrencyRates();
  const { data: bankAccounts = [] } = useBankAccounts();
  const { data: wallets = [] } = useWallets();
  const { data: catalogMethods = [] } = usePaymentMethods();
  const authTenantId = useAuthStore((state) => state.user?.tenantId ?? null);
  const { data: tenant } = useTenant(authTenantId);
  const { data: taxes = [] } = useTaxes();
  const tenantCountry = String(tenant?.country ?? '').toUpperCase();
  const igtfEligibleIssuer = tenantCountry === 'VE' && Boolean(tenant?.isSpecialTaxpayer);
  const transactionTaxFor = useCallback(
    (method?: CatalogPaymentMethod): number => {
      if (!igtfEligibleIssuer || !method?.applyTransactionTax) return 0;
      const tax = method.transactionTaxId
        ? taxes.find((item) => item.id === method.transactionTaxId)
        : taxes.find(
            (item) =>
              item.type === 'TRANSACTION_TAX' &&
              (item.localCode === 'IGTF' || item.code === 'VE_IGTF_3'),
          );
      if (!tax || tax.type !== 'TRANSACTION_TAX' || !tax.isActive) return 0;
      return Math.max(0, Number(tax.rate) || 0) / 100;
    },
    [igtfEligibleIssuer, taxes],
  );
  const setPaymentContext = usePosStore((state) => state.setPaymentContext);
  const tenantCurrencyQuery = useTenantCurrencies();
  const effectiveCurrencyQuery = useEffectiveCurrencies(branchId);
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);
  const acceptedCurrencyCodes = useMemo(() => {
    const effectiveRows = Array.isArray(effectiveCurrencyQuery.data)
      ? effectiveCurrencyQuery.data
      : [];
    const tenantRows = Array.isArray(tenantCurrencyQuery.data) ? tenantCurrencyQuery.data : [];
    const rows = branchId && effectiveRows.length > 0 ? effectiveRows : tenantRows;
    const enabled = rows
      .filter((currency) => currency.isBase || currency.isEnabled)
      .map((currency) => normalizeCurrency(currency.currency));
    return enabled.length > 0 ? enabled : [normalizeCurrency(baseCurrency)];
  }, [baseCurrency, branchId, effectiveCurrencyQuery.data, tenantCurrencyQuery.data]);
  const acceptedCurrencyOptions = useMemo(
    () =>
      acceptedCurrencyCodes.flatMap((code) => {
        const option = currencyOptions.find(
          (candidate) => normalizeCurrency(candidate.value) === code,
        );
        return option ? [option] : [];
      }),
    [acceptedCurrencyCodes, currencyOptions],
  );
  const activeMethods = useMemo(
    () => catalogMethods.filter((method) => method.isActive),
    [catalogMethods],
  );
  const catalogMethodFor = useCallback(
    (row: PaymentDraft): CatalogPaymentMethod | undefined =>
      activeMethods.find((method) => method.id === row.paymentMethodId),
    [activeMethods],
  );
  const methodLabelFor = (row: PaymentDraft): string =>
    catalogMethodFor(row)?.name ??
    PAYMENT_METHODS.find((method) => method.id === row.method)?.label ??
    PAYMENT_METHODS[0].label;
  const editingIndex = rows.findIndex((row) => row.id === editingPaymentId);
  const editingRow = editingIndex >= 0 ? rows[editingIndex] : null;
  const commissionRateForRow = useCallback(
    (row: PaymentDraft): number => catalogMethodFor(row)?.commissionRate ?? 0,
    [catalogMethodFor],
  );
  const igtfRateForRow = useCallback(
    (row: PaymentDraft): number =>
      normalizeCurrency(row.currency) === normalizeCurrency(baseCurrency)
        ? 0
        : transactionTaxFor(catalogMethodFor(row)),
    [baseCurrency, transactionTaxFor, catalogMethodFor],
  );

  const paymentSplits = useMemo(
    () =>
      rows.map((row) =>
        splitReceivedAmount(
          Number(row.amount) || 0,
          commissionRateForRow(row),
          igtfRateForRow(row),
        ),
      ),
    [rows, commissionRateForRow, igtfRateForRow],
  );
  const toDocument = documentToBaseRate > 0 ? 1 / documentToBaseRate : 1;
  const surchargeTotal = paymentSplits.reduce(
    (sum, split, index) =>
      sum + round2(split.surcharge * (Number(rows[index].exchangeRate) || 0) * toDocument),
    0,
  );
  const igtfTotal = paymentSplits.reduce(
    (sum, split, index) =>
      sum + round2(split.igtf * (Number(rows[index].exchangeRate) || 0) * toDocument),
    0,
  );
  const grandTotal = baseTotal + surchargeTotal + igtfTotal;

  const rateOptions = useCallback(
    (currency: string): RegisteredRateOption[] => {
      const normalized = normalizeCurrency(currency);
      const base = normalizeCurrency(baseCurrency);
      if (normalized === base) return [];
      return rates
        .filter((rate) => Number(rate.rate) > 0)
        .map((rate) => {
          const from = normalizeCurrency(rate.fromCurrency);
          const to = normalizeCurrency(rate.toCurrency);
          if (from === normalized && to === base) {
            return {
              id: rate.id,
              rate: Number(rate.rate),
              label: `${Number(rate.rate).toFixed(2)} · ${from}/${to}`,
            };
          }
          if (from === base && to === normalized) {
            return {
              id: rate.id,
              rate: 1 / Number(rate.rate),
              label: `${(1 / Number(rate.rate)).toFixed(2)} · ${normalized}/${base} (inversa)`,
            };
          }
          return null;
        })
        .filter((option): option is RegisteredRateOption => option !== null);
    },
    [baseCurrency, rates],
  );

  const findRegisteredRate = useCallback(
    (currency: string): { rate: string; id?: string } => {
      const normalized = normalizeCurrency(currency);
      if (normalized === normalizeCurrency(baseCurrency)) return { rate: '1' };
      const option = rateOptions(currency)[0];
      return option ? { rate: String(option.rate), id: option.id } : { rate: '' };
    },
    [baseCurrency, rateOptions],
  );

  const baseSurchargeTotal = surchargeTotal;
  const summary = summarizePayments(
    rows,
    grandTotal,
    baseCurrency,
    documentCurrency,
    documentToBaseRate,
    commissionRateForRow,
    igtfRateForRow,
  );

  const catalogPatch = useCallback(
    (row: PaymentDraft, method: CatalogPaymentMethod): Partial<PaymentDraft> => {
      const kind = METHOD_FOR_CATALOG_TYPE[method.type] ?? row.method;
      const destinationType = method.destinationType ?? DESTINATION_FOR_METHOD[kind];
      const destinationId =
        destinationType === 'BANK_ACCOUNT'
          ? (method.defaultAccountId ?? '')
          : destinationType === 'WALLET'
            ? (method.defaultWalletId ?? '')
            : '';
      const bankAccount =
        destinationType === 'BANK_ACCOUNT'
          ? bankAccounts.find((account) => account.id === destinationId)
          : undefined;
      const wallet =
        destinationType === 'WALLET'
          ? wallets.find((item) => item.id === destinationId)
          : undefined;
      const destinationCurrency =
        destinationType === 'CASH_DRAWER'
          ? undefined
          : (bankAccount?.currency ??
            wallet?.currency ??
            method.defaultDestinationCurrency ??
            undefined);
      const currency = normalizeCurrency(destinationCurrency || documentCurrency);
      const registered = findRegisteredRate(currency);
      const targetExchangeRate = Number(registered.rate) > 0 ? Number(registered.rate) : 1;
      const targetIgtfRate =
        normalizeCurrency(currency) !== normalizeCurrency(baseCurrency)
          ? transactionTaxFor(method)
          : 0;
      const otherApplied = rows.reduce((sum, candidate) => {
        if (candidate.id === row.id) return sum;
        return (
          sum +
          summarizePayments(
            [candidate],
            0,
            baseCurrency,
            baseCurrency,
            1,
            commissionRateForRow,
            igtfRateForRow,
          ).applied
        );
      }, 0);
      const remainingDebt = Math.max(0, round2(baseTotal - otherApplied));
      const debtInTarget = suggestDebtAmount(remainingDebt, targetExchangeRate);
      const commissionRate = Math.max(0, Number(method.commissionRate) || 0);
      const suggestedAmount =
        debtInTarget > 0
          ? round2(
              debtInTarget +
                round2(debtInTarget * commissionRate) +
                round2(debtInTarget * targetIgtfRate),
            )
          : 0;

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
        bankName: bankAccount?.bankName ?? '',
        amount: suggestedAmount > 0 ? suggestedAmount.toFixed(2) : row.amount,
      };
    },
    [
      bankAccounts,
      wallets,
      documentCurrency,
      baseCurrency,
      findRegisteredRate,
      transactionTaxFor,
      commissionRateForRow,
      igtfRateForRow,
      rows,
      baseTotal,
    ],
  );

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
    if (!destinationCurrency) return acceptedCurrencyOptions;
    const allowed = normalizeCurrency(destinationCurrency);
    const filtered = acceptedCurrencyOptions.filter(
      (option) => normalizeCurrency(option.value) === allowed,
    );
    return filtered.length > 0
      ? filtered
      : currencyOptions.filter((option) => normalizeCurrency(option.value) === allowed);
  };

  useEffect(() => {
    if (catalogInitializedRef.current || activeMethods.length === 0) return;
    catalogInitializedRef.current = true;
    const initial = activeMethods.find((method) => method.type === 'CASH') ?? activeMethods[0];
    setRows((current) =>
      current.map((row) => (row.paymentMethodId ? row : { ...row, ...catalogPatch(row, initial) })),
    );
  }, [activeMethods, catalogPatch]);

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
    const targetRate = changeRateFromBase(currency);
    const documentRate = changeRateFromBase(documentCurrency);
    return documentRate > 0 ? targetRate / documentRate : 1;
  };

  const documentRateForBase = changeRateFromBase(documentCurrency);
  const baseChangeAmount = round2(
    summary.change / (documentRateForBase > 0 ? documentRateForBase : 1),
  );

  const cashCurrencies = rows
    .filter((row) => row.method === 'CASH')
    .map((row) => normalizeCurrency(row.currency));
  const denominationsFor = (currency: string) =>
    availableDenominations.filter(
      (entry) => normalizeCurrency(entry.currency) === normalizeCurrency(currency),
    );
  const usesUnknownAvailability = (currency: string, breakdown: Record<string, number>) =>
    Object.entries(breakdown).some(
      ([denomination, quantity]) =>
        quantity > 0 &&
        denominationsFor(currency).some(
          (entry) => Number(entry.denomValue) === Number(denomination) && entry.available === null,
        ),
    );
  const unknownAvailabilityUsed =
    rows.some(
      (row) =>
        row.method === 'CASH' &&
        usesUnknownAvailability(row.currency, row.denominationBreakdown ?? {}),
    ) ||
    changeLines.some((line) => usesUnknownAvailability(line.currency, line.denominationBreakdown));
  const availabilityConfirmedValid = !unknownAvailabilityUsed || manualAvailabilityConfirmed;
  const breakdownAmount = (line: ChangeLineDraft) =>
    round2(
      Object.entries(line.denominationBreakdown).reduce(
        (sum, [denomination, quantity]) => sum + Number(denomination) * quantity,
        0,
      ),
    );
  const usableChangeDenominations = availableDenominations.filter((entry) => {
    if (entry.isActive === false) return false;
    return entry.available === null ? manualAvailabilityConfirmed : entry.available > 0;
  });
  const changeRateFor = (currency: string) => {
    const rate = changeRateFromDocument(currency);
    return rate > 0 ? rate : 1;
  };
  const changeDeliveredDocument = round2(
    changeLines.reduce(
      (sum, line) => sum + breakdownAmount(line) / changeRateFor(line.currency),
      0,
    ),
  );
  const changeRoundingAdjustmentDocument = round2(
    Math.max(0, summary.change - changeDeliveredDocument),
  );
  const deliveredChangeDocument = changeDeliveredDocument;
  const smallestChangeDenominationDocument = usableChangeDenominations.reduce<number | null>(
    (smallest, entry) => {
      const value = Number(entry.denomValue) / changeRateFor(entry.currency);
      if (!(value > 0)) return smallest;
      return smallest === null || value < smallest ? value : smallest;
    },
    null,
  );
  const changeLinesHaveUsableDenominations =
    availableDenominations.length === 0 || usableChangeDenominations.length > 0;
  const effectiveChangeLines = changeLines
    .filter((line) => Object.values(line.denominationBreakdown).some((quantity) => quantity > 0))
    .map((line, index) => {
      const deliveredDocumentAmount = breakdownAmount(line) / changeRateFor(line.currency);
      const rawDocumentAmount =
        deliveredDocumentAmount + (index === 0 ? changeRoundingAdjustmentDocument : 0);
      return {
        ...line,
        amount: round6(rawDocumentAmount * changeRateFor(line.currency)),
        deliveredDocumentAmount,
        rawDocumentAmount,
      };
    });
  const hasDetailedBreakdown = effectiveChangeLines.length > 0;
  const needsDetailedChange = summary.change > EPSILON && rows.some((row) => row.method === 'CASH');
  const changeLineDocumentTotal = effectiveChangeLines.reduce(
    (sum, line) => sum + line.rawDocumentAmount,
    0,
  );
  const changeLinesValid =
    summary.change <= EPSILON ||
    (hasDetailedBreakdown &&
      changeDeliveredDocument > 0 &&
      changeDeliveredDocument <= summary.change + EPSILON &&
      changeLineDocumentTotal + EPSILON >= summary.change);
  const changeLinesBreakdownValid = effectiveChangeLines.every((line) =>
    Object.entries(line.denominationBreakdown)
      .filter(([, quantity]) => quantity > 0)
      .every(([denomination, quantity]) => {
        const available = denominationsFor(line.currency).find(
          (entry) => Number(entry.denomValue) === Number(denomination),
        );
        return (
          available?.available === null ||
          available === undefined ||
          quantity <= available.available
        );
      }),
  );
  const changeAcceptanceValid = effectiveChangeLines.every(
    (line) => cashCurrencies.includes(normalizeCurrency(line.currency)) || line.acceptedByCustomer,
  );
  const receivedBreakdownValid = rows.every((row) => {
    const entries = Object.entries(row.denominationBreakdown ?? {}).filter(
      ([, quantity]) => quantity > 0,
    );
    if (entries.length === 0) return true;
    if (
      Math.abs(
        round2(
          entries.reduce(
            (sum, [denomination, quantity]) => sum + Number(denomination) * quantity,
            0,
          ),
        ) - round2(Number(row.amount) || 0),
      ) > EPSILON
    )
      return false;
    return entries.every(([denomination, quantity]) => {
      const available = denominationsFor(row.currency).find(
        (entry) => Number(entry.denomValue) === Number(denomination),
      );
      return (
        available?.available === null || available === undefined || quantity <= available.available
      );
    });
  });

  useEffect(() => {
    const registered = findRegisteredRate(documentCurrency);
    setRows((current) =>
      current.map((row) => ({
        ...row,
        currency: documentCurrency,
        exchangeRate: registered.rate || '1',
        registeredRate: registered.rate || '1',
        currencyRateId: registered.id,
      })),
    );
  }, [documentCurrency, findRegisteredRate]);

  useEffect(() => {
    setRows((current) =>
      current.map((row) => {
        const registered = findRegisteredRate(row.currency);
        if (!registered.rate || row.exchangeRate !== row.registeredRate) return row;
        return {
          ...row,
          exchangeRate: registered.rate,
          registeredRate: registered.rate,
          currencyRateId: registered.id,
        };
      }),
    );
  }, [baseCurrency, rates, findRegisteredRate]);

  useEffect(() => {
    const first = rows[0];
    setPaymentContext({
      paymentMethodId: first?.paymentMethodId ?? null,
      currencyRateId: first?.currencyRateId ?? null,
      surcharge: surchargeTotal,
      transactionTax: igtfTotal,
    });
  }, [rows, surchargeTotal, igtfTotal, setPaymentContext]);

  const destinationOptions = (type: PaymentDestinationType, currency: string) => {
    const normalized = normalizeCurrency(currency);
    if (type === 'BANK_ACCOUNT') {
      return bankAccounts
        .filter((account) => normalizeCurrency(account.currency) === normalized)
        .map((account) => ({
          value: account.id,
          label: `${account.bankName} · ${account.accountNumber}`,
        }));
    }
    if (type === 'WALLET') {
      return wallets
        .filter((wallet) => normalizeCurrency(wallet.currency) === normalized)
        .map((wallet) => ({ value: wallet.id, label: wallet.name }));
    }
    return [];
  };

  const destinationOptionsForRow = (row: PaymentDraft) => {
    const options = destinationOptions(row.destinationType, row.currency);
    if (!row.destinationId || options.some((option) => option.value === row.destinationId)) {
      return options;
    }
    return [
      {
        value: row.destinationId,
        label: row.destinationType === 'WALLET' ? 'Billetera por defecto' : 'Cuenta por defecto',
      },
      ...options,
    ];
  };

  const destinationValid = rows.every(
    (row) => row.destinationType === 'CASH_DRAWER' || !!row.destinationId,
  );
  const reasonValid = rows.every(
    (row) => row.rateReason.trim() || Number(row.exchangeRate) === Number(row.registeredRate),
  );
  const changeRulesValid =
    !needsDetailedChange ||
    (hasDetailedBreakdown &&
      changeLinesValid &&
      changeLinesBreakdownValid &&
      changeLinesHaveUsableDenominations &&
      changeAcceptanceValid);
  const baseCanConfirm =
    summary.valid &&
    destinationValid &&
    reasonValid &&
    receivedBreakdownValid &&
    availabilityConfirmedValid &&
    !isProcessing;
  const canConfirm = baseCanConfirm && changeRulesValid;

  useEffect(() => {
    addPaymentButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!summary.valid || summary.change <= 0) setChangeDrawerOpen(false);
  }, [summary.change, summary.valid]);

  useEffect(() => {
    if (!editingPaymentId) return;
    const input = inputRefs.current[editingPaymentId];
    input?.focus();
    input?.select();
  }, [editingPaymentId, rows.length]);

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

  const openPaymentEditor = (row: PaymentDraft) => {
    editingSnapshotRef.current = { ...row };
    editingIsNewRef.current = false;
    setEditingPaymentId(row.id);
  };

  const cancelPaymentEditor = () => {
    if (editingPaymentId) {
      if (editingIsNewRef.current) {
        removeRow(editingPaymentId);
      } else if (editingSnapshotRef.current) {
        updateRow(editingPaymentId, editingSnapshotRef.current);
      }
    }
    editingSnapshotRef.current = null;
    editingIsNewRef.current = false;
    setEditingPaymentId(null);
  };

  const savePaymentEditor = () => {
    editingSnapshotRef.current = null;
    editingIsNewRef.current = false;
    setEditingPaymentId(null);
  };

  const addRow = () => {
    const remaining = summarizePayments(
      rows,
      grandTotal,
      baseCurrency,
      documentCurrency,
      documentToBaseRate,
      commissionRateForRow,
      igtfRateForRow,
    ).remaining;
    const rowCurrency = rows.length === 0 ? documentCurrency : baseCurrency;
    const registered = findRegisteredRate(rowCurrency);
    const row = createPaymentRow(
      'CASH',
      remaining > 0 ? remaining.toFixed(2) : '',
      rowCurrency,
      registered.rate || '1',
    );
    row.currencyRateId = registered.id;
    setRows((current) => [...current, row]);
    setLastAddedId(row.id);
    openPaymentEditor(row);
    editingIsNewRef.current = true;
  };

  const removeRow = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
    if (editingPaymentId === id) {
      editingSnapshotRef.current = null;
      editingIsNewRef.current = false;
      setEditingPaymentId(null);
    }
  };

  const openChangeDrawer = () => {
    if (!hasDetailedBreakdown) {
      const currencies = new Set(
        usableChangeDenominations.map((entry) => normalizeCurrency(entry.currency)),
      );
      if (currencies.size === 0) currencies.add(changeCurrencyCode);
      setChangeLines(
        [...currencies].map((currency) => ({
          id: crypto.randomUUID(),
          currency,
          amount: '0',
          denominationBreakdown: {},
          acceptedByCustomer: !cashCurrencies.includes(currency),
        })),
      );
    }
    setChangeDrawerOpen(true);
  };

  const suggestChange = () => {
    const suggestion = suggestCombinedChangeBreakdown(
      summary.change,
      availableDenominations,
      changeRateFromDocument,
      manualAvailabilityConfirmed,
    );
    setChangeLines(
      suggestion.lines.map((line) => {
        const currency = normalizeCurrency(line.currency);
        return {
          id: crypto.randomUUID(),
          currency,
          amount: line.amount.toFixed(6),
          denominationBreakdown: line.breakdown,
          acceptedByCustomer: !cashCurrencies.includes(currency),
        };
      }),
    );
  };

  const closeChangeDrawer = () => {
    if (
      !changeLinesValid ||
      !changeLinesBreakdownValid ||
      !changeLinesHaveUsableDenominations ||
      !changeAcceptanceValid ||
      !availabilityConfirmedValid
    )
      return;
    setChangeDrawerOpen(false);
  };

  const confirm = () => {
    if (!canConfirm) return;
    onConfirm(
      rows.map((row, index) => ({
        method: API_METHOD[row.method],
        amount: paymentSplits[index].base,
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
        receivedAmount: row.method === 'CASH' ? round2(Number(row.amount) || 0) : undefined,
        denominationBreakdown: row.method === 'CASH' ? row.denominationBreakdown : undefined,
      })),
      summary.change,
      normalizeCurrency(changeCurrencyCode),
      {
        total: baseTotal,
        surcharge: baseSurchargeTotal,
        change: baseChangeAmount,
      },
      effectiveChangeLines.map((line): ChangeLineInput => ({
        currency: normalizeCurrency(line.currency),
        amount: line.amount,
        denominationBreakdown: Object.fromEntries(
          Object.entries(line.denominationBreakdown).filter(([, quantity]) => quantity > 0),
        ),
        acceptedByCustomer: line.acceptedByCustomer,
        availabilityConfirmed: manualAvailabilityConfirmed,
      })),
    );
  };

  const handleCobrar = () => {
    if (!baseCanConfirm) return;
    if (!changeRulesValid) {
      openChangeDrawer();
      return;
    }
    confirm();
  };

  const setDenominationQuantity = (currency: string, denomination: number, quantity: number) => {
    const normalized = normalizeCurrency(currency);
    const key = String(denomination);
    const entry = denominationsFor(normalized).find(
      (item) => Number(item.denomValue) === denomination,
    );
    const max =
      entry === undefined || entry.available === null ? Infinity : Number(entry.available);
    const safeQuantity = Math.max(0, Math.min(max, Math.floor(quantity || 0)));
    setChangeLines((current) => {
      if (current.some((line) => line.currency === normalized)) {
        return current.map((line) =>
          line.currency === normalized
            ? {
                ...line,
                denominationBreakdown: { ...line.denominationBreakdown, [key]: safeQuantity },
              }
            : line,
        );
      }
      return [
        ...current,
        {
          id: crypto.randomUUID(),
          currency: normalized,
          amount: '0',
          denominationBreakdown: { [key]: safeQuantity },
          acceptedByCustomer: !cashCurrencies.includes(normalized),
        },
      ];
    });
  };

  const renderPaymentEditor = (row: PaymentDraft, index: number) => {
    const receivedBase = paymentBaseAmount(row) / documentToBaseRate;
    const selectedMethod = catalogMethodFor(row);
    const paymentSplit = paymentSplits[index];
    const netBase = (paymentSplit.base * (Number(row.exchangeRate) || 0)) / documentToBaseRate;
    const igtf = (paymentSplit.igtf * (Number(row.exchangeRate) || 0)) / documentToBaseRate;
    const applied = Math.max(0, netBase);
    const catalogOptions = selectedMethod
      ? activeMethods.filter((method) => method.type === selectedMethod.type)
      : activeMethods;
    const amount = Number(row.amount) || 0;
    const showBase =
      normalizeCurrency(row.currency) !== normalizeCurrency(baseCurrency) ||
      Number(row.exchangeRate) !== 1;

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {activeMethods.length > 0
            ? activeMethods.map((method) => {
                const Icon = METHOD_ICONS_BY_TYPE[method.type] ?? CreditCard;
                const selected = row.paymentMethodId === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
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
                    type="button"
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
              disabled={Boolean(destinationCurrencyForRow(row))}
              onChange={(e) => changeCurrency(row, e.target.value)}
              className="w-full min-w-0 rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted"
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
            className="w-full rounded-lg border border-border-light px-2 py-2 text-sm text-text-primary outline-none focus:border-accent"
          />
        )}

        {showBase && amount > 0 && Number(row.exchangeRate) > 0 && (
          <p className="text-[11px] text-text-muted">
            Recibido:{' '}
            <span className="font-medium tabular-nums text-text-secondary">
              {formatMoney(receivedBase, documentCurrency)}
            </span>
            {igtf > 0 && (
              <>
                {' · IGTF: '}
                <span className="font-medium tabular-nums text-text-secondary">
                  {formatMoney(igtf, documentCurrency)}
                </span>
              </>
            )}
            {' · Abono al pedido: '}
            <span className="font-medium tabular-nums text-text-secondary">
              {formatMoney(applied, documentCurrency)}
            </span>
          </p>
        )}

        {selectedMethod && (
          <p className="text-[11px] text-text-secondary">
            {selectedMethod.name}
            {paymentSplit.rate > 0 && (
              <>
                {' · Recargo '}
                {formatPercent(paymentSplit.rate)}
                {': '}
                <span className="tabular-nums">
                  {formatMoney(paymentSplit.surcharge, row.currency)}
                </span>
              </>
            )}
            {paymentSplit.igtf > 0 && (
              <>
                {' · IGTF '}
                {formatPercent(paymentSplit.igtfRate)}
                {': '}
                <span className="tabular-nums">{formatMoney(paymentSplit.igtf, row.currency)}</span>
              </>
            )}
            {' · Base del pago '}
            <span className="tabular-nums">{formatMoney(paymentSplit.base, row.currency)}</span>
          </p>
        )}

        <details className="rounded-lg border border-border-light px-3 py-2">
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
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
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
                  {destinationOptionsForRow(row).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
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
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        {rows.length === 0 && (
          <div className="rounded-xl border border-dashed border-border-light px-4 py-8 text-center">
            <p className="text-sm font-medium text-text-primary">No hay pagos registrados</p>
            <p className="mt-1 text-xs text-text-muted">
              Agrega un pago para registrar el monto recibido, la moneda y el método.
            </p>
          </div>
        )}
        {rows.map((row, index) => {
          const selectedMethod = catalogMethodFor(row);
          const Icon = selectedMethod
            ? (METHOD_ICONS_BY_TYPE[selectedMethod.type] ?? CreditCard)
            : METHOD_ICONS[row.method];
          const paymentSplit = paymentSplits[index];

          return (
            <div
              key={row.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-alpha text-accent">
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">Pago {index + 1}</p>
                  <p className="truncate text-sm text-text-primary">
                    {methodLabelFor(row)} · Base del pago{' '}
                    {formatMoney(paymentSplit.base, row.currency)}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    Recibido {formatMoney(Number(row.amount) || 0, row.currency)} · {row.currency}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  onClick={() => openPaymentEditor(row)}
                  aria-label={`Editar pago ${index + 1}`}
                  className="flex items-center gap-1 rounded-lg border border-border-light px-2 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:outline-none"
                >
                  <Pencil aria-hidden className="h-3.5 w-3.5" />
                  Editar
                </button>
                <button
                  onClick={() => removeRow(row.id)}
                  aria-label={`Eliminar pago ${index + 1}`}
                  className="flex items-center gap-1 rounded-lg border border-border-light px-2 py-1.5 text-xs font-medium text-text-secondary hover:border-error hover:text-error focus-visible:border-error focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 aria-hidden className="h-3.5 w-3.5" />
                  Eliminar
                </button>
              </div>
            </div>
          );
        })}

        <button
          ref={addPaymentButtonRef}
          onClick={addRow}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-light px-3 py-2 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:outline-none"
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar pago
        </button>
      </div>

      <footer className="shrink-0 border-t border-border px-6 py-4">
        <div className="mb-3 space-y-1 rounded-lg bg-surface-hover px-3 py-2 text-xs">
          <div className="flex justify-between">
            <span
              className={
                summary.covered && !summary.nonCashOverpay
                  ? 'font-medium text-success'
                  : 'font-medium text-error'
              }
            >
              Recibido: {formatMoney(summary.paid, documentCurrency)}
            </span>
            <span className="text-text-secondary">
              Total de la venta{' '}
              <span className="tabular-nums">{formatMoney(grandTotal, documentCurrency)}</span>
            </span>
          </div>
          {summary.remaining > 0 && (
            <div className="flex justify-between text-error">
              <span>Falta</span>
              <span className="font-medium tabular-nums">
                {formatMoney(summary.remaining, documentCurrency)}
              </span>
            </div>
          )}
          {summary.change > EPSILON && (
            <div className="mt-2 border-t border-border-light pt-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium tabular-nums text-text-primary">
                    Vuelto{' '}
                    {formatMoney(
                      summary.change * changeRateFromDocument(changeCurrencyCode),
                      changeCurrencyCode,
                    )}
                  </p>
                  {changeCurrencyCode !== documentCurrency && (
                    <p className="text-[11px] tabular-nums text-text-muted">
                      en {documentCurrency}: {formatMoney(summary.change, documentCurrency)}
                    </p>
                  )}
                  {hasDetailedBreakdown && (
                    <p className="text-[11px] tabular-nums text-success">
                      Entregado{' '}
                      {formatMoney(
                        deliveredChangeDocument * changeRateFromDocument(changeCurrencyCode),
                        changeCurrencyCode,
                      )}
                      {' · '}Ajuste{' '}
                      {formatMoney(
                        changeRoundingAdjustmentDocument *
                          changeRateFromDocument(changeCurrencyCode),
                        changeCurrencyCode,
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={openChangeDrawer}
                  className="shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-medium text-text-primary hover:bg-surface-hover"
                >
                  {hasDetailedBreakdown ? 'Cambiar vuelto' : 'Dar vuelto'}
                </button>
              </div>
              {needsDetailedChange && !hasDetailedBreakdown && (
                <p className="mt-1 text-[11px] text-warning">
                  Define los billetes antes de cobrar.
                </p>
              )}
            </div>
          )}
          <details className="pt-2 text-[11px] text-text-muted">
            <summary className="cursor-pointer">Desglose</summary>
            <div className="mt-1 space-y-0.5">
              <div className="flex justify-between">
                <span>Deuda de la venta (productos + IVA)</span>
                <span className="tabular-nums">{formatMoney(baseTotal, documentCurrency)}</span>
              </div>
              {surchargeTotal > 0 && (
                <div className="flex justify-between">
                  <span>Recargo métodos de pago</span>
                  <span className="tabular-nums">
                    {formatMoney(surchargeTotal, documentCurrency)}
                  </span>
                </div>
              )}
              {summary.igtf > 0 && (
                <div className="flex justify-between">
                  <span>IGTF incluido</span>
                  <span className="tabular-nums">
                    {formatMoney(summary.igtf, documentCurrency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>
                  {summary.igtf > 0 && summary.surcharge > 0
                    ? 'Abono del pago (recibido − recargo − IGTF)'
                    : summary.igtf > 0
                      ? 'Abono del pago (recibido − IGTF)'
                      : summary.surcharge > 0
                        ? 'Abono del pago (recibido − recargo)'
                        : 'Abono del pago'}
                </span>
                <span className="tabular-nums">
                  {formatMoney(summary.applied, documentCurrency)}
                </span>
              </div>
            </div>
          </details>
        </div>

        {rows.length === 0 && (
          <p className="mb-3 text-xs text-error">Agrega un pago para continuar.</p>
        )}
        {rows.length > 0 && !summary.rowsValid && (
          <p className="mb-3 text-xs text-error">
            Cada pago necesita un monto mayor a 0 y una tasa válida. En moneda extranjera, el total
            debe cubrir recargos e IGTF cuando correspondan.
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
        {summary.rowsValid && !receivedBreakdownValid && (
          <p className="mb-3 text-xs text-error">
            El desglose de billetes recibidos debe coincidir con el monto y respetar lo disponible
            en caja.
          </p>
        )}
        {summary.rowsValid && summary.nonCashOverpay && (
          <p className="mb-3 text-xs text-error">
            Solo el efectivo puede exceder el total. Ajusta los pagos con tarjeta, transferencia o
            pago móvil.
          </p>
        )}
        {unknownAvailabilityUsed && !changeDrawerOpen && (
          <label className="mb-3 flex items-start gap-2 text-xs text-text-secondary">
            <input
              type="checkbox"
              checked={manualAvailabilityConfirmed}
              onChange={(event) => setManualAvailabilityConfirmed(event.target.checked)}
              className="mt-0.5"
            />
            Confirmo manualmente la disponibilidad de billetes sin conteo inicial
          </label>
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
            onClick={handleCobrar}
            disabled={!baseCanConfirm}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isProcessing ? 'Procesando...' : 'COBRAR'}
            {!isProcessing && (
              <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">Enter</kbd>
            )}
          </button>
        </div>
      </footer>
      <Drawer
        open={editingRow !== null}
        onClose={cancelPaymentEditor}
        title={`Editar pago ${editingIndex + 1}`}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cancelPaymentEditor}
              className="flex-1 rounded-lg border border-border-light px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-hover"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={savePaymentEditor}
              className="flex-1 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
            >
              Guardar pago
            </button>
          </div>
        }
      >
        {editingRow ? renderPaymentEditor(editingRow, editingIndex) : null}
      </Drawer>
      <Drawer
        open={changeDrawerOpen}
        onClose={closeChangeDrawer}
        title="Dar vuelto"
        footer={
          <button
            type="button"
            onClick={closeChangeDrawer}
            className="w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
          >
            Listo
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-border px-3 py-2">
            <div>
              <p className="text-[11px] text-text-muted">Vuelto exacto</p>
              <p className="font-semibold tabular-nums text-text-primary">
                {formatMoney(
                  summary.change * changeRateFromDocument(changeCurrencyCode),
                  changeCurrencyCode,
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-muted">Cambio a entregar</p>
              <p className="font-semibold tabular-nums text-text-primary">
                {formatMoney(
                  deliveredChangeDocument * changeRateFromDocument(changeCurrencyCode),
                  changeCurrencyCode,
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-muted">Ajuste por redondeo</p>
              <p className="font-semibold tabular-nums text-text-primary">
                {formatMoney(
                  changeRoundingAdjustmentDocument * changeRateFromDocument(changeCurrencyCode),
                  changeCurrencyCode,
                )}
              </p>
            </div>
            <p className="col-span-3 text-[11px] text-text-muted">
              Menor billete disponible:{' '}
              {smallestChangeDenominationDocument !== null
                ? formatMoney(
                    smallestChangeDenominationDocument * changeRateFromDocument(changeCurrencyCode),
                    changeCurrencyCode,
                  )
                : '—'}
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-text-secondary">Billetes disponibles</p>
              <button
                type="button"
                onClick={suggestChange}
                className="rounded-lg bg-accent/10 px-2 py-1 text-xs font-medium text-accent hover:bg-accent/20"
              >
                Sugerir billetes
              </button>
            </div>
            {changeLines.map((line) => {
              const given = breakdownAmount(line);
              const denominations = denominationsFor(line.currency);
              if (denominations.length === 0 && given === 0) return null;
              return (
                <section key={line.id} className="rounded-lg border border-border px-3 py-2">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-text-primary">
                        {line.currency}
                      </span>
                      <span className="rounded bg-surface-hover px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-text-primary">
                        Entregado: {formatMoney(given, line.currency)}
                      </span>
                      <span className="text-[11px] tabular-nums text-text-muted">
                        Equivale:{' '}
                        {formatMoney(given / changeRateFor(line.currency), documentCurrency)}
                      </span>
                    </div>
                    {!cashCurrencies.includes(normalizeCurrency(line.currency)) && (
                      <div className="flex items-center gap-1 text-[11px] text-text-secondary">
                        <input
                          id={`accept-${line.id}`}
                          type="checkbox"
                          aria-label="Aceptada por el cliente"
                          checked={line.acceptedByCustomer}
                          onChange={(event) =>
                            setChangeLines((current) =>
                              current.map((item) =>
                                item.id === line.id
                                  ? { ...item, acceptedByCustomer: event.target.checked }
                                  : item,
                              ),
                            )
                          }
                        />
                        <label htmlFor={`accept-${line.id}`}>Cliente acepta otra moneda</label>
                      </div>
                    )}
                  </header>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                    {denominations.map((entry) => {
                      const key = String(entry.denomValue);
                      const value = line.denominationBreakdown[key] ?? 0;
                      return (
                        <label
                          key={`${line.id}-${key}`}
                          className="flex items-center justify-between gap-1 rounded-md border border-border-light px-2 py-1 text-xs"
                        >
                          <span className="tabular-nums">
                            {formatMoney(entry.denomValue, entry.currency)}
                          </span>
                          <span className="text-[10px] text-text-muted">
                            {entry.available === null ? 'libre' : `x${entry.available}`}
                          </span>
                          <input
                            aria-label={`Billetes de ${key} ${entry.currency}`}
                            type="number"
                            min={0}
                            max={entry.available ?? undefined}
                            value={value}
                            onChange={(event) =>
                              setDenominationQuantity(
                                entry.currency,
                                entry.denomValue,
                                Number(event.target.value),
                              )
                            }
                            className="w-10 rounded border border-border bg-surface px-1 text-right text-xs tabular-nums"
                          />
                        </label>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          {needsDetailedChange && !hasDetailedBreakdown && (
            <output className="text-xs text-warning">
              Registra los billetes que vas a entregar o usa «Sugerir billetes».
            </output>
          )}
          {hasDetailedBreakdown && !changeLinesValid && (
            <p role="alert" className="text-xs text-error">
              Entregas{' '}
              {formatMoney(
                deliveredChangeDocument * changeRateFromDocument(changeCurrencyCode),
                changeCurrencyCode,
              )}{' '}
              de{' '}
              {formatMoney(
                summary.change * changeRateFromDocument(changeCurrencyCode),
                changeCurrencyCode,
              )}
              . Ajusta los billetes o usa «Sugerir billetes»; el vuelto entregado no puede superar
              el exacto.
            </p>
          )}
          {!changeLinesBreakdownValid && (
            <p role="alert" className="text-xs text-error">
              Hay billetes por encima de lo disponible en caja.
            </p>
          )}
          {!changeLinesHaveUsableDenominations && (
            <p role="alert" className="text-xs text-error">
              No hay denominaciones disponibles para dar vuelto en una de las monedas.
            </p>
          )}
          {hasDetailedBreakdown && !changeAcceptanceValid && (
            <p role="alert" className="text-xs text-error">
              Confirma que el cliente acepta el vuelto en otra moneda.
            </p>
          )}
          {unknownAvailabilityUsed && (
            <label className="flex items-start gap-2 text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={manualAvailabilityConfirmed}
                onChange={(event) => setManualAvailabilityConfirmed(event.target.checked)}
                className="mt-0.5"
              />
              Confirmo manualmente la disponibilidad de billetes sin conteo inicial
            </label>
          )}
        </div>
      </Drawer>
    </div>
  );
}
