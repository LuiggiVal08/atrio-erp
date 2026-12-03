import type { PaymentMethod } from '../store/pos-store';
import { normalizeCurrency } from '@/shared/lib/currency';

export type PaymentDestinationType = 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'WALLET';

export interface PaymentDraft {
  id: string;
  method: PaymentMethod;
  amount: string;
  currency: string;
  exchangeRate: string;
  registeredRate: string;
  currencyRateId?: string;
  paymentMethodId?: string;
  rateReason: string;
  destinationType: PaymentDestinationType;
  destinationId: string;
  bankName: string;
  reference: string;
  details: string;
  denominationBreakdown?: Record<string, number>;
}

export interface PaymentSummary {
  paid: number;
  applied: number;
  surcharge: number;
  igtf: number;
  cashPaid: number;
  nonCashPaid: number;
  remaining: number;
  change: number;
  rowsValid: boolean;
  covered: boolean;
  nonCashOverpay: boolean;
  valid: boolean;
}

export const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'CASH', label: 'Efectivo' },
  { id: 'CARD', label: 'Tarjeta' },
  { id: 'TRANSFER', label: 'Transferencia' },
  { id: 'MOBILE_PAYMENT', label: 'Pago Móvil' },
  { id: 'POINT', label: 'Punto' },
  { id: 'WALLET', label: 'Billetera' },
];

export const DESTINATION_FOR_METHOD: Record<PaymentMethod, PaymentDestinationType> = {
  CASH: 'CASH_DRAWER',
  CARD: 'BANK_ACCOUNT',
  TRANSFER: 'BANK_ACCOUNT',
  MOBILE_PAYMENT: 'BANK_ACCOUNT',
  POINT: 'BANK_ACCOUNT',
  WALLET: 'WALLET',
};

const EPSILON = 0.01;
export const DEFAULT_IGTF_RATE = 0.03;

export const roundCurrencyAmount = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const round2 = roundCurrencyAmount;
const round6 = (value: number) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
const ceil2 = (value: number) => Math.ceil((value - 1e-9) * 100) / 100;

export function suggestDebtAmount(debtInBase: number, exchangeRate: number): number {
  if (!(debtInBase > 0) || !(exchangeRate > 0)) return 0;
  const exact = debtInBase / exchangeRate;
  const rounded = round2(exact);
  return round2(rounded * exchangeRate) + EPSILON >= debtInBase
    ? rounded
    : ceil2(exact);
}

export function createPaymentRow(
  method: PaymentMethod = 'CASH',
  amount = '',
  currency = '',
  registeredRate = '1',
): PaymentDraft {
  return {
    id: crypto.randomUUID(),
    method,
    amount,
    currency,
    exchangeRate: registeredRate,
    registeredRate,
    currencyRateId: undefined,
    paymentMethodId: undefined,
    rateReason: '',
    destinationType: DESTINATION_FOR_METHOD[method],
    destinationId: '',
    bankName: '',
    reference: '',
    details: '',
    denominationBreakdown: undefined,
  };
}

export function paymentBaseAmount(row: PaymentDraft): number {
  const amount = Number(row.amount) || 0;
  const rate = Number(row.exchangeRate) || 0;
  return amount * rate;
}

export function paymentIgtfAmount(
  row: PaymentDraft,
  baseCurrency: string,
  rate = DEFAULT_IGTF_RATE,
  amount = Number(row.amount) || 0,
  debtAmount?: number,
): number {
  if (row.currency.toUpperCase() === baseCurrency.toUpperCase()) return 0;
  const debt = debtAmount ?? (Number(amount) || 0);
  return round2(debt * (Number(row.exchangeRate) || 0) * Math.max(0, Number(rate) || 0));
}

export function paymentAppliedAmount(
  row: PaymentDraft,
  baseCurrency: string,
  rate = DEFAULT_IGTF_RATE,
  amount = Number(row.amount) || 0,
): number {
  const split = splitReceivedAmount(
    Number(amount) || 0,
    0,
    row.currency.toUpperCase() === baseCurrency.toUpperCase() ? 0 : Math.max(0, Number(rate) || 0),
  );
  return round2(split.base * (Number(row.exchangeRate) || 0));
}

export function summarizePayments(
  rows: PaymentDraft[],
  total: number,
  baseCurrency = '',
  _documentCurrency = baseCurrency,
  documentToBaseRate = 1,
  commissionRateFor?: (row: PaymentDraft) => number,
  igtfRateFor?: (row: PaymentDraft) => number,
): PaymentSummary {
  let paid = 0;
  let applied = 0;
  let surcharge = 0;
  let igtf = 0;
  let cashPaid = 0;
  let nonCashPaid = 0;
  let overpayTolerance = EPSILON;
  const toDocument = documentToBaseRate > 0 ? 1 / documentToBaseRate : 1;

  for (const row of rows) {
    const exchangeRate = Number(row.exchangeRate) || 0;
    const igtfRate = igtfRateFor
      ? igtfRateFor(row)
      : row.currency.toUpperCase() === baseCurrency.toUpperCase() ? 0 : DEFAULT_IGTF_RATE;
    const split = splitReceivedAmount(
      Number(row.amount) || 0,
      commissionRateFor ? commissionRateFor(row) : 0,
      igtfRate,
    );
    const rowApplied = round2(split.base * exchangeRate * toDocument);
    const rowSurcharge = round2(split.surcharge * exchangeRate * toDocument);
    const rowIgtf = round2(split.igtf * exchangeRate * toDocument);
    const rowPaid = rowApplied + rowSurcharge + rowIgtf;
    paid += rowPaid;
    applied += rowApplied;
    surcharge += rowSurcharge;
    igtf += rowIgtf;
    if (row.method === 'CASH') cashPaid += rowPaid;
    else {
      nonCashPaid += rowPaid;
      overpayTolerance += exchangeRate * EPSILON * toDocument;
    }
  }

  const rowsValid =
    rows.length > 0 &&
    rows.every((row) => Number(row.amount) > 0 && Number(row.exchangeRate) > 0);

  const covered = paid + EPSILON >= total;
  const nonCashOverpay = nonCashPaid > total + overpayTolerance;

  return {
    paid: round2(paid),
    applied: round2(applied),
    surcharge: round2(surcharge),
    igtf: round2(igtf),
    cashPaid: round2(cashPaid),
    nonCashPaid: round2(nonCashPaid),
    remaining: round2(Math.max(0, total - paid)),
    change: round2(Math.max(0, paid - total)),
    rowsValid,
    covered,
    nonCashOverpay,
    valid: rowsValid && covered && !nonCashOverpay,
  };
}

export interface SurchargeSplit {
  rate: number;
  igtfRate: number;
  base: number;
  surcharge: number;
  igtf: number;
  received: number;
}

export function paymentSurchargeBaseAmount(
  row: PaymentDraft,
  commissionRate: number,
  igtfRate = 0,
): number {
  return round2(
    splitReceivedAmount(Number(row.amount) || 0, commissionRate, igtfRate).surcharge
      * (Number(row.exchangeRate) || 0),
  );
}

export function splitReceivedAmount(
  received: number,
  commissionRate: number,
  igtfRate = 0,
): SurchargeSplit {
  const rate = Math.max(0, Number(commissionRate) || 0);
  const taxRate = Math.max(0, Number(igtfRate) || 0);
  const gross = round2(Math.max(0, Number(received) || 0));
  const factor = 1 + rate + taxRate;
  const estimate = factor > 0 ? gross / factor : gross;
  const center = Math.round(estimate * 100);
  const build = (cents: number): SurchargeSplit => {
    const base = cents / 100;
    const surcharge = round2(base * rate);
    const igtf = round2(base * taxRate);
    return {
      rate,
      igtfRate: taxRate,
      base,
      surcharge,
      igtf,
      received: round2(base + surcharge + igtf),
    };
  };

  for (let offset = 0; offset <= 3; offset += 1) {
    const candidates = offset === 0 ? [center] : [center - offset, center + offset];
    for (const cents of candidates) {
      if (cents < 0) continue;
      const split = build(cents);
      if (Math.abs(split.received - gross) < EPSILON / 2) return split;
    }
  }

  return build(Math.max(0, Math.round(estimate * 100)));
}

export const CHANGE_ROUNDING_MODE = 'COMBINE_AVAILABLE_DENOMINATIONS';
export const LEGACY_CHANGE_ROUNDING_MODE = 'FLOOR_TO_MIN_AVAILABLE_DENOMINATION';

export interface AvailableDenominationLike {
  currency: string;
  denomValue: number;
  isActive?: boolean;
  available: number | null;
}

export interface ChangeRoundingResult {
  step: number | null;
  deliveredAmount: number;
  adjustment: number;
}

export function getUsableChangeDenominations(
  denominations: AvailableDenominationLike[],
  currency: string,
  availabilityConfirmed = false,
): AvailableDenominationLike[] {
  const code = normalizeCurrency(currency);
  return denominations.filter((entry) => {
    if (entry.isActive === false || normalizeCurrency(entry.currency) !== code) return false;
    if (entry.available === null) return availabilityConfirmed;
    return entry.available > 0;
  });
}

export function roundChangeForDenominations(
  exactAmount: number,
  denominations: AvailableDenominationLike[],
  currency: string,
  availabilityConfirmed = false,
): ChangeRoundingResult {
  const usable = getUsableChangeDenominations(denominations, currency, availabilityConfirmed);
  const values = usable
    .map((entry) => Number(entry.denomValue))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (values.length === 0) {
    return { step: null, deliveredAmount: round2(exactAmount), adjustment: 0 };
  }
  const step = Math.min(...values);
  const deliveredAmount = round2(Math.floor((exactAmount + 1e-9) / step) * step);
  return { step, deliveredAmount, adjustment: round2(exactAmount - deliveredAmount) };
}

export function suggestChangeBreakdown(
  exactAmount: number,
  denominations: AvailableDenominationLike[],
  currency: string,
  availabilityConfirmed = false,
): ChangeRoundingResult & { breakdown: Record<string, number> } {
  const rounded = roundChangeForDenominations(exactAmount, denominations, currency, availabilityConfirmed);
  const breakdown: Record<string, number> = {};
  if (rounded.step === null || rounded.deliveredAmount <= 0) return { ...rounded, breakdown };

  const usable = getUsableChangeDenominations(denominations, currency, availabilityConfirmed)
    .sort((left, right) => Number(right.denomValue) - Number(left.denomValue));
  let remaining = rounded.deliveredAmount;
  for (const entry of usable) {
    const denomination = Number(entry.denomValue);
    if (!(denomination > 0)) continue;
    const limit = entry.available === null ? Number.POSITIVE_INFINITY : Number(entry.available);
    const quantity = Math.min(Math.floor((remaining + 1e-9) / denomination), Math.max(0, limit));
    if (quantity <= 0) continue;
    breakdown[String(denomination)] = quantity;
    remaining = round2(remaining - quantity * denomination);
  }
  return { ...rounded, breakdown };
}

export interface CombinedChangeLineSuggestion {
  currency: string;
  amount: number;
  breakdown: Record<string, number>;
}

export interface CombinedChangeSuggestion {
  lines: CombinedChangeLineSuggestion[];
  deliveredDocumentAmount: number;
  adjustment: number;
}

export function suggestCombinedChangeBreakdown(
  exactDocumentAmount: number,
  denominations: AvailableDenominationLike[],
  rateFromDocument: (currency: string) => number,
  availabilityConfirmed = false,
): CombinedChangeSuggestion {
  const targetCents = Math.max(0, Math.floor(exactDocumentAmount * 100 + 1e-6));
  if (targetCents === 0) {
    return { lines: [], deliveredDocumentAmount: 0, adjustment: round6(exactDocumentAmount) };
  }

  interface DenominationGroup {
    id: number;
    currency: string;
    denomination: number;
    cents: number;
    limit: number;
  }
  const groups = new Map<string, DenominationGroup>();
  for (const entry of denominations) {
    if (entry.isActive === false) continue;
    if (entry.available === null ? !availabilityConfirmed : !(entry.available > 0)) continue;
    const currency = normalizeCurrency(entry.currency);
    const denomination = Number(entry.denomValue);
    const rate = rateFromDocument(currency);
    if (!(denomination > 0) || !(rate > 0)) continue;
    const cents = Math.max(1, Math.round((denomination / rate) * 100));
    const limit = entry.available === null
      ? Math.ceil(targetCents / cents) + 1
      : Math.floor(Number(entry.available));
    const key = `${currency}:${denomination}`;
    const existing = groups.get(key);
    if (existing) existing.limit += limit;
    else groups.set(key, {
      id: groups.size,
      currency,
      denomination,
      cents,
      limit,
    });
  }

  interface KnapsackItem {
    groupId: number;
    denomination: number;
    count: number;
    cents: number;
  }
  const items: KnapsackItem[] = [];
  for (const group of groups.values()) {
    let remaining = group.limit;
    let power = 1;
    while (remaining > 0) {
      const count = Math.min(power, remaining);
      items.push({
        groupId: group.id,
        denomination: group.denomination,
        count,
        cents: group.cents * count,
      });
      remaining -= count;
      power *= 2;
    }
  }

  const bestValue = new Int32Array(targetCents + 1).fill(-1);
  const takeItem = new Int32Array(targetCents + 1).fill(-1);
  bestValue[0] = 0;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    for (let cents = targetCents; cents >= item.cents; cents -= 1) {
      const previous = bestValue[cents - item.cents];
      if (previous < 0 || previous + item.cents <= bestValue[cents]) continue;
      bestValue[cents] = previous + item.cents;
      takeItem[cents] = index;
    }
  }

  let bestCents = 0;
  for (let cents = 1; cents <= targetCents; cents += 1) {
    if (bestValue[cents] > bestValue[bestCents]) bestCents = cents;
  }

  const quantities = new Map<number, number>();
  let cursor = bestCents;
  while (cursor > 0) {
    const index = takeItem[cursor];
    if (index < 0) break;
    const item = items[index];
    quantities.set(item.groupId, (quantities.get(item.groupId) ?? 0) + item.count);
    cursor -= item.cents;
  }

  const byCurrency = new Map<string, CombinedChangeLineSuggestion>();
  for (const group of groups.values()) {
    const quantity = quantities.get(group.id) ?? 0;
    if (quantity <= 0) continue;
    const line = byCurrency.get(group.currency) ?? {
      currency: group.currency,
      amount: 0,
      breakdown: {},
    };
    line.amount = round6(line.amount + group.denomination * quantity);
    line.breakdown[String(group.denomination)] = quantity;
    byCurrency.set(group.currency, line);
  }
  const deliveredDocumentAmount = round6(bestCents / 100);
  const adjustment = round6(exactDocumentAmount - deliveredDocumentAmount);
  const lines = [...byCurrency.values()];
  if (adjustment > 0 && lines.length > 0) {
    const firstRate = rateFromDocument(lines[0].currency);
    if (firstRate > 0) lines[0].amount = round6(lines[0].amount + adjustment * firstRate);
  }
  return {
    lines,
    deliveredDocumentAmount,
    adjustment,
  };
}
