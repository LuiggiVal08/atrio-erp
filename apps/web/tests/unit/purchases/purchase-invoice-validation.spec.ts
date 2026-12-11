import { describe, expect, it } from 'vitest';

import {
  purchaseInvoiceCancelSchema,
  purchaseInvoiceCreditSchema,
  purchaseInvoiceFormSchema,
  purchaseInvoicePaymentSchema,
} from '@/shared/validation/purchase-invoice';

const invoice = {
  purchaseOrderId: 'b2d7a4d8-8c1f-4f22-9f9b-8bd1f7a5f001',
  invoiceNumber: 'FAC-001',
  controlNumber: '',
  issueDate: '2026-11-19',
  dueDate: '',
  currency: 'VES',
  subtotal: 100,
  taxAmount: 16,
  withholdingAmount: 0,
  total: 116,
  notes: '',
  varianceReason: '',
  lines: [
    {
      documentLineId: 'c2d7a4d8-8c1f-4f22-9f9b-8bd1f7a5f002',
      quantity: 2,
      unitPrice: 50,
      taxRate: 16,
      description: 'Tubo PVC',
      productId: undefined,
      warehouseId: undefined,
      unitOfMeasure: undefined,
      note: undefined,
      discountRate: undefined,
      discountAmount: undefined,
      lineTotal: 116,
      taxes: undefined,
    },
  ],
};

describe('purchase invoice validation', () => {
  it('accepts a complete invoice payload', () => {
    expect(purchaseInvoiceFormSchema.safeParse(invoice).success).toBe(true);
  });

  it('requires at least one invoice line', () => {
    const result = purchaseInvoiceFormSchema.safeParse({ ...invoice, lines: [] });
    expect(result.success).toBe(false);
  });

  it('requires a cash register, reference and payment method for payments', () => {
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: '',
        amount: 10,
        currency: 'VES',
        paymentReference: '',
        paymentMethod: 'cash',
      }).success,
    ).toBe(false);
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: 'register-1',
        amount: 10,
        currency: 'VES',
        paymentReference: 'PAGO-1',
      }).success,
    ).toBe(false);
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: 'register-1',
        amount: 10,
        currency: 'VES',
        paymentReference: 'PAGO-1',
        paymentMethod: 'transfer',
      }).success,
    ).toBe(true);
  });

  it('accepts a bank account instead of a cash register', () => {
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: '',
        bankAccountId: 'bank-1',
        amount: 10,
        currency: 'VES',
        paymentReference: 'PAGO-1',
        paymentMethod: 'transfer',
      }).success,
    ).toBe(true);
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: '',
        bankAccountId: '',
        amount: 10,
        currency: 'VES',
        paymentReference: 'PAGO-1',
        paymentMethod: 'transfer',
      }).success,
    ).toBe(false);
  });

  it('rejects unsupported payment methods', () => {
    expect(
      purchaseInvoicePaymentSchema.safeParse({
        cashRegisterId: 'register-1',
        amount: 10,
        currency: 'VES',
        paymentReference: 'PAGO-1',
        paymentMethod: 'UNKNOWN',
      }).success,
    ).toBe(false);
  });

  it('requires a reason for credits and cancellations', () => {
    expect(purchaseInvoiceCreditSchema.safeParse({ amount: 5, reason: '' }).success).toBe(false);
    expect(purchaseInvoiceCancelSchema.safeParse({ reason: '' }).success).toBe(false);
  });
});
