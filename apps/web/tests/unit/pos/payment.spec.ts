import { describe, expect, it } from 'vitest';

import {
  createPaymentRow,
  paymentBaseAmount,
  paymentSurchargeBaseAmount,
  roundChangeForDenominations,
  splitReceivedAmount,
  suggestChangeBreakdown,
  suggestCombinedChangeBreakdown,
  suggestDebtAmount,
  summarizePayments,
  type PaymentDraft,
} from '@/modules/pos/lib/payment';

const row = (overrides: Partial<PaymentDraft>): PaymentDraft => ({
  ...createPaymentRow(),
  ...overrides,
});

describe('mixed payment summary', () => {
  it('accepts an exact cash payment', () => {
    const summary = summarizePayments([row({ method: 'CASH', amount: '116' })], 116);

    expect(summary.valid).toBe(true);
    expect(summary.paid).toBe(116);
    expect(summary.change).toBe(0);
    expect(summary.remaining).toBe(0);
  });

  it('summarizes foreign payments in the base document currency', () => {
    const summary = summarizePayments(
      [
        row({
          method: 'CASH',
          amount: '2.58',
          currency: 'USD',
          exchangeRate: '40',
          registeredRate: '40',
        }),
      ],
      100,
      'VES',
      'VES',
      1,
      undefined,
      () => 0.03,
    );

    expect(summary.paid).toBe(103.2);
    expect(summary.igtf).toBe(3.2);
    expect(summary.applied).toBe(100);
    expect(summary.valid).toBe(true);
  });

  it('gives change when cash exceeds the total', () => {
    const summary = summarizePayments([row({ method: 'CASH', amount: '120' })], 116);

    expect(summary.valid).toBe(true);
    expect(summary.change).toBe(4);
  });

  it('rejects a card payment that exceeds the total', () => {
    const summary = summarizePayments([row({ method: 'CARD', amount: '120' })], 116);

    expect(summary.valid).toBe(false);
    expect(summary.nonCashOverpay).toBe(true);
  });

  it('accepts a card and cash split without change', () => {
    const summary = summarizePayments(
      [row({ method: 'CARD', amount: '100' }), row({ method: 'CASH', amount: '16' })],
      116,
    );

    expect(summary.valid).toBe(true);
    expect(summary.paid).toBe(116);
    expect(summary.change).toBe(0);
  });

  it('gives change only from the cash portion of a split payment', () => {
    const summary = summarizePayments(
      [row({ method: 'TRANSFER', amount: '100' }), row({ method: 'CASH', amount: '20' })],
      116,
    );

    expect(summary.valid).toBe(true);
    expect(summary.nonCashOverpay).toBe(false);
    expect(summary.change).toBe(4);
  });

  it('reports the missing amount when underpaid', () => {
    const summary = summarizePayments([row({ method: 'CASH', amount: '50' })], 116);

    expect(summary.valid).toBe(false);
    expect(summary.covered).toBe(false);
    expect(summary.remaining).toBe(66);
  });

  it('rejects rows without amount or rate', () => {
    const summary = summarizePayments(
      [
        row({ method: 'CASH', amount: '0' }),
        row({ method: 'CARD', amount: '10', exchangeRate: '0' }),
      ],
      116,
    );

    expect(summary.rowsValid).toBe(false);
    expect(summary.valid).toBe(false);
  });

  it('converts foreign currency amounts to the payable total including IGTF', () => {
    const foreign = row({ method: 'CARD', amount: '10', currency: 'USD', exchangeRate: '40' });

    expect(paymentBaseAmount(foreign)).toBe(400);

    const summary = summarizePayments([foreign], 412, 'VES', 'VES', 1, undefined, () => 0.03);
    expect(summary.valid).toBe(false);
    expect(summary.igtf).toBe(11.6);
    expect(summary.remaining).toBe(12);

    const withIgtf = row({
      method: 'CARD',
      amount: '10.3095',
      currency: 'USD',
      exchangeRate: '40',
    });
    const coveredSummary = summarizePayments([withIgtf], 412.38, 'VES', 'VES', 1);
    expect(coveredSummary.valid).toBe(true);
    expect(coveredSummary.paid).toBe(412.4);
  });

  it('takes IGTF from the pre-surcharge amount when a commission applies', () => {
    const summary = summarizePayments(
      [row({ method: 'CARD', amount: '2.06', currency: 'USD', exchangeRate: '40' })],
      82.4,
      'VES',
      'VES',
      1,
      () => 0.03,
      () => 0.03,
    );

    expect(summary.igtf).toBe(2.4);
    expect(summary.applied).toBe(77.6);
    expect(summary.paid).toBe(82.4);
    expect(summary.valid).toBe(true);
  });

  it('does not use exchange-rate rounding tolerance to accept an underpayment the API rejects', () => {
    const summary = summarizePayments(
      [row({ method: 'CARD', amount: '10', currency: 'USD', exchangeRate: '40' })],
      400.3,
      'VES',
      'VES',
      1,
    );

    expect(summary.paid).toBe(400);
    expect(summary.covered).toBe(false);
    expect(summary.valid).toBe(false);
  });

  it('tolerates a one-cent foreign overpay caused by currency rounding', () => {
    const summary = summarizePayments(
      [row({ method: 'CARD', amount: '27.30', currency: 'USD', exchangeRate: '40' })],
      1091.6,
      'VES',
      'VES',
      1,
      () => 0.03,
    );

    expect(summary.nonCashOverpay).toBe(false);
    expect(summary.valid).toBe(true);
  });

  it('uses accounted coverage instead of the raw converted receipt to report the remaining amount', () => {
    const summary = summarizePayments(
      [
        row({
          method: 'CARD',
          amount: '27.29',
          currency: 'USD',
          exchangeRate: '926.3592',
          registeredRate: '926.3592',
        }),
      ],
      25280.35,
      'VES',
      'VES',
      1,
      () => 0.03,
      () => 0.03,
    );

    expect(summary.applied).toBe(23853.75);
    expect(summary.surcharge).toBe(713.3);
    expect(summary.igtf).toBe(713.3);
    expect(summary.paid).toBe(25280.35);
    expect(summary.remaining).toBe(0);
    expect(summary.valid).toBe(true);
  });
});

describe('payment method surcharge split', () => {
  it('splits a received amount into base and 3% surcharge', () => {
    const split = splitReceivedAmount(179.22, 0.03);

    expect(split.rate).toBe(0.03);
    expect(split.base).toBe(174);
    expect(split.surcharge).toBe(5.22);
  });

  it('does not apply a surcharge when the method has no commission', () => {
    const split = splitReceivedAmount(174, 0);

    expect(split.base).toBe(174);
    expect(split.surcharge).toBe(0);
  });

  it('converts a foreign-method surcharge to base currency using the payment rate', () => {
    const surcharge = paymentSurchargeBaseAmount(
      row({ method: 'CARD', amount: '103', currency: 'USD', exchangeRate: '40' }),
      0.03,
    );

    expect(surcharge).toBe(120);
  });

  it('derives debt, surcharge and IGTF independently from the received foreign amount', () => {
    const split = splitReceivedAmount(27.29, 0.03, 0.03);

    expect(split.base).toBe(25.75);
    expect(split.surcharge).toBe(0.77);
    expect(split.igtf).toBe(0.77);
    expect(split.base + split.surcharge + split.igtf).toBe(27.29);
  });
});

describe('suggestDebtAmount', () => {
  it('uses the rounded conversion when it already covers the debt', () => {
    expect(suggestDebtAmount(3788.81, 926.3592)).toBe(4.09);
  });

  it('rounds up only when the rounded conversion would leave debt uncovered', () => {
    expect(suggestDebtAmount(23855.6, 926.3592)).toBe(25.76);
    expect(suggestDebtAmount(23855.7, 926.3592)).toBe(25.76);
  });
});

describe('change denomination rounding', () => {
  const denominations = [
    { currency: 'VES', denomValue: 50, available: 14 },
    { currency: 'VES', denomValue: 20, available: 1 },
    { currency: 'VES', denomValue: 10, available: 2 },
    { currency: 'VES', denomValue: 5, available: 0 },
    { currency: 'USD', denomValue: 10, available: 4 },
    { currency: 'USD', denomValue: 2, available: 4 },
  ];

  it('floors to the smallest denomination with real availability in any currency', () => {
    expect(roundChangeForDenominations(741.09, denominations, 'VED')).toEqual({
      step: 10,
      deliveredAmount: 740,
      adjustment: 1.09,
    });
    expect(roundChangeForDenominations(5.5, denominations, 'USD')).toEqual({
      step: 2,
      deliveredAmount: 4,
      adjustment: 1.5,
    });
  });

  it('suggests a bill breakdown for the delivered amount only', () => {
    expect(suggestChangeBreakdown(741.09, denominations, 'VES')).toEqual({
      step: 10,
      deliveredAmount: 740,
      adjustment: 1.09,
      breakdown: { 50: 14, 20: 1, 10: 2 },
    });
  });

  it('does not use catalog denominations without a confirmed opening count', () => {
    const unknown = [{ currency: 'ABC', denomValue: 5, available: null }];

    expect(roundChangeForDenominations(12.4, unknown, 'ABC').step).toBeNull();
    expect(roundChangeForDenominations(12.4, unknown, 'ABC', true)).toEqual({
      step: 5,
      deliveredAmount: 10,
      adjustment: 2.4,
    });
  });

  it('returns an empty breakdown when the exact change is below the step', () => {
    expect(suggestChangeBreakdown(5, denominations, 'VES')).toEqual({
      step: 10,
      deliveredAmount: 0,
      adjustment: 5,
      breakdown: {},
    });
  });

  it('combines bills across currencies without exceeding the exact change', () => {
    const result = suggestCombinedChangeBreakdown(
      100,
      [
        { currency: 'USD', denomValue: 1, available: 2 },
        { currency: 'VES', denomValue: 10, available: 10 },
      ],
      (currency) => (currency === 'USD' ? 1 / 40 : 1),
    );

    expect(result.deliveredDocumentAmount).toBe(100);
    expect(result.adjustment).toBe(0);
    expect(result.lines).toEqual([
      expect.objectContaining({ currency: 'USD', amount: 2, breakdown: { 1: 2 } }),
      expect.objectContaining({ currency: 'VES', amount: 20, breakdown: { 10: 2 } }),
    ]);
  });

  it('keeps the best mixed combination when it cannot match the exact change', () => {
    const result = suggestCombinedChangeBreakdown(
      100,
      [
        { currency: 'USD', denomValue: 1, available: 3 },
        { currency: 'VES', denomValue: 25, available: 1 },
      ],
      (currency) => (currency === 'USD' ? 1 / 40 : 1),
    );

    expect(result.deliveredDocumentAmount).toBe(80);
    expect(result.adjustment).toBe(20);
    expect(result.lines).toEqual([
      expect.objectContaining({ currency: 'USD', amount: 2.5, breakdown: { 1: 2 } }),
    ]);
  });
});
