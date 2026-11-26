import { describe, expect, it } from 'vitest';
import {
  createPaymentRow,
  paymentBaseAmount,
  paymentSurchargeBaseAmount,
  splitReceivedAmount,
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
      [row({ method: 'CASH', amount: '2.58', currency: 'USD', exchangeRate: '40', registeredRate: '40' })],
      100,
      'VES',
      'VES',
      1,
    );

    expect(summary.paid).toBe(103.2);
    expect(summary.igtf).toBe(3.1);
    expect(summary.applied).toBe(100.1);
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
      [row({ method: 'CASH', amount: '0' }), row({ method: 'CARD', amount: '10', exchangeRate: '0' })],
      116,
    );

    expect(summary.rowsValid).toBe(false);
    expect(summary.valid).toBe(false);
  });

  it('converts foreign currency amounts to the base total', () => {
    const foreign = row({ method: 'CARD', amount: '10', currency: 'USD', exchangeRate: '40' });

    expect(paymentBaseAmount(foreign)).toBe(400);

    const summary = summarizePayments([foreign], 400);
    expect(summary.valid).toBe(false);
    expect(summary.igtf).toBe(12);
    expect(summary.remaining).toBe(12);

    const withIgtf = row({ method: 'CARD', amount: '10.3095', currency: 'USD', exchangeRate: '40' });
    const coveredSummary = summarizePayments([withIgtf], 400);
    expect(coveredSummary.valid).toBe(true);
    expect(coveredSummary.paid).toBe(412.38);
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
});
