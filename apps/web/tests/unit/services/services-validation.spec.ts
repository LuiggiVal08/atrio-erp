import { describe, expect, it } from 'vitest';

import {
  billFormSchema,
  payBillFormSchema,
  quickPaymentFormSchema,
  serviceFormSchema,
} from '../../../src/shared/validation/services';

describe('services validation', () => {
  it('accepts a valid service and bill with a branch', () => {
    const serviceResult = serviceFormSchema.safeParse({
      name: 'Internet',
      currency: 'VES',
      periodicity: 'MONTHLY',
      branchId: '11111111-1111-1111-1111-111111111111',
    });
    const billResult = billFormSchema.safeParse({
      serviceId: 'svc-1',
      period: '2026-11',
      amount: 100,
      currency: 'VES',
      branchId: '11111111-1111-1111-1111-111111111111',
    });
    expect(serviceResult.success && serviceResult.data.branchId).toBe(
      '11111111-1111-1111-1111-111111111111',
    );
    expect(billResult.success && billResult.data.branchId).toBe(
      '11111111-1111-1111-1111-111111111111',
    );
  });

  it('rejects an external payment without a supported destination', () => {
    const result = payBillFormSchema.safeParse({
      amount: 100,
      currency: 'VES',
      paymentMethod: 'external',
      destinationType: 'INVALID',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a quick payment with a new branch-bound service', () => {
    const result = quickPaymentFormSchema.safeParse({
      name: 'Internet',
      period: '2026-11',
      amount: 100,
      currency: 'VES',
      paymentMethod: 'cash',
      destinationType: 'EXTERNAL',
      branchId: '11111111-1111-1111-1111-111111111111',
    });
    expect(result.success && result.data.branchId).toBe('11111111-1111-1111-1111-111111111111');
  });

  it('rejects a zero payment amount', () => {
    const result = payBillFormSchema.safeParse({
      amount: 0,
      currency: 'VES',
      paymentMethod: 'cash',
      destinationType: 'CASH_DRAWER',
      cashRegisterId: 'reg-1',
    });
    expect(result.success).toBe(false);
  });
});
