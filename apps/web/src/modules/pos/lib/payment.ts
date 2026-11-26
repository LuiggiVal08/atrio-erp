import type { PaymentMethod } from '../store/pos-store';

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
}

export interface PaymentSummary {
  paid: number;
  applied: number;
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

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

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
  };
}

export function paymentBaseAmount(row: PaymentDraft): number {
  const amount = Number(row.amount) || 0;
  const rate = Number(row.exchangeRate) || 0;
  return amount * rate;
}

export function paymentIgtfAmount(row: PaymentDraft, baseCurrency: string, rate = DEFAULT_IGTF_RATE): number {
  if (row.currency === baseCurrency) return 0;
  return paymentBaseAmount(row) * rate;
}

export function paymentAppliedAmount(row: PaymentDraft, baseCurrency: string): number {
  return Math.max(0, paymentBaseAmount(row) - paymentIgtfAmount(row, baseCurrency));
}

export function summarizePayments(
  rows: PaymentDraft[],
  total: number,
  baseCurrency = '',
  _documentCurrency = baseCurrency,
  documentToBaseRate = 1,
): PaymentSummary {
  let paid = 0;
  let applied = 0;
  let igtf = 0;
  let cashPaid = 0;
  let nonCashPaid = 0;
  const toDocument = documentToBaseRate > 0 ? 1 / documentToBaseRate : 1;

  for (const row of rows) {
    const base = paymentBaseAmount(row) * toDocument;
    const rowIgtf = paymentIgtfAmount(row, baseCurrency) * toDocument;
    const rowApplied = Math.max(0, base - rowIgtf);
    paid += base;
    applied += rowApplied;
    igtf += rowIgtf;
    if (row.method === 'CASH') cashPaid += rowApplied;
    else nonCashPaid += rowApplied;
  }

  const rowsValid =
    rows.length > 0 &&
    rows.every((row) => Number(row.amount) > 0 && Number(row.exchangeRate) > 0);

  const covered = applied + EPSILON >= total;
  const nonCashOverpay = nonCashPaid > total + EPSILON;

  return {
    paid: round2(paid),
    applied: round2(applied),
    igtf: round2(igtf),
    cashPaid: round2(cashPaid),
    nonCashPaid: round2(nonCashPaid),
    remaining: round2(Math.max(0, total - applied)),
    change: round2(Math.max(0, paid - total - igtf)),
    rowsValid,
    covered,
    nonCashOverpay,
    valid: rowsValid && covered && !nonCashOverpay,
  };
}

export interface SurchargeSplit {
  rate: number;
  base: number;
  surcharge: number;
}

export function paymentSurchargeBaseAmount(row: PaymentDraft, commissionRate: number): number {
  return round2(splitReceivedAmount(Number(row.amount) || 0, commissionRate).surcharge * (Number(row.exchangeRate) || 0));
}

export function splitReceivedAmount(received: number, commissionRate: number): SurchargeSplit {
  const rate = Math.max(0, Number(commissionRate) || 0);
  const gross = Math.max(0, Number(received) || 0);
  const base = round2(rate > 0 ? gross / (1 + rate) : gross);
  return { rate, base, surcharge: round2(gross - base) };
}
