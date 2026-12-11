import { describe, expect, it } from 'vitest';

import type { ServiceBill, ServiceItem } from '../../../src/modules/services/hooks/useServices';
import {
  buildServiceDebtSummary,
  daysUntilDue,
} from '../../../src/modules/services/lib/service-debts';

const now = new Date(2026, 10, 23, 12, 0, 0);

function bill(overrides: Partial<ServiceBill> = {}): ServiceBill {
  return {
    id: 'bill-1',
    serviceId: 'svc-rent',
    serviceName: 'Alquiler',
    period: '2026-11',
    amount: 100,
    paidAmount: 0,
    balance: 100,
    igtfAmount: 0,
    currency: 'VES',
    status: 'PENDING',
    effectiveStatus: 'PENDING',
    dueDate: '2026-11-30T00:00:00.000Z',
    branchId: 'branch-caracas',
    partnerId: null,
    paidAt: null,
    ...overrides,
  };
}

function service(overrides: Partial<ServiceItem> = {}): ServiceItem {
  return {
    id: 'svc-rent',
    name: 'Alquiler',
    currency: 'VES',
    periodicity: 'MONTHLY',
    defaultAmount: 100,
    isActive: true,
    branchId: 'branch-caracas',
    partnerId: null,
    ...overrides,
  };
}

describe('service debt summary', () => {
  it('groups outstanding debt by branch and service', () => {
    const summary = buildServiceDebtSummary(
      [
        bill({ id: 'bill-1', balance: 120, dueDate: '2026-11-30T00:00:00.000Z' }),
        bill({ id: 'bill-2', balance: 80, dueDate: '2026-12-15T00:00:00.000Z' }),
        bill({
          id: 'bill-3',
          serviceId: 'svc-wifi',
          serviceName: 'Wifi',
          balance: 45,
          currency: 'USD',
          branchId: 'branch-valencia',
          dueDate: '2026-11-25T00:00:00.000Z',
        }),
      ],
      [
        service(),
        service({ id: 'svc-wifi', name: 'Wifi', currency: 'USD', branchId: 'branch-valencia' }),
      ],
      [
        { id: 'branch-caracas', name: 'Caracas' },
        { id: 'branch-valencia', name: 'Valencia' },
      ],
      now,
      'VES',
    );

    expect(summary.groups.map((group) => group.branchName)).toEqual(['Caracas', 'Valencia']);
    expect(summary.groups[0].rows[0].serviceName).toBe('Alquiler');
    expect(summary.groups[0].rows[0].balanceByCurrency).toEqual([{ currency: 'VES', amount: 200 }]);
    expect(summary.groups[0].rows[0].billCount).toBe(2);
    expect(summary.groups[1].rows[0].balanceByCurrency).toEqual([{ currency: 'USD', amount: 45 }]);
    expect(summary.balanceByCurrency).toEqual([
      { currency: 'VES', amount: 200 },
      { currency: 'USD', amount: 45 },
    ]);
  });

  it('marks overdue balances and finds the next charge', () => {
    const summary = buildServiceDebtSummary(
      [
        bill({
          id: 'bill-overdue',
          balance: 60,
          dueDate: '2026-11-18T00:00:00.000Z',
          effectiveStatus: 'OVERDUE',
        }),
        bill({
          id: 'bill-next',
          serviceId: 'svc-light',
          serviceName: 'Luz',
          balance: 30,
          dueDate: '2026-11-27T00:00:00.000Z',
        }),
      ],
      [service(), service({ id: 'svc-light', name: 'Luz' })],
      [{ id: 'branch-caracas', name: 'Caracas' }],
      now,
      'VES',
    );

    expect(summary.overdueByCurrency).toEqual([{ currency: 'VES', amount: 60 }]);
    expect(summary.groups[0].rows.find((row) => row.serviceId === 'svc-rent')?.status).toBe(
      'OVERDUE',
    );
    expect(summary.nextBill?.id).toBe('bill-overdue');
    expect(summary.nextBill?.daysUntilDue).toBe(-5);
  });

  it('places company-wide services in their own group and ignores paid bills', () => {
    const summary = buildServiceDebtSummary(
      [
        bill({
          id: 'bill-hosting',
          serviceId: 'svc-hosting',
          serviceName: 'Hosting',
          branchId: null,
          balance: 90,
        }),
        bill({ id: 'bill-paid', balance: 0, status: 'PAID', effectiveStatus: 'PAID' }),
      ],
      [service({ id: 'svc-hosting', name: 'Hosting', branchId: null })],
      [],
      now,
      'VES',
      'Empresa',
    );

    expect(summary.groups).toHaveLength(1);
    expect(summary.groups[0].branchName).toBe('Empresa');
    expect(summary.billCount).toBe(1);
    expect(summary.serviceCount).toBe(1);
  });

  it('computes whole days remaining without a due date', () => {
    expect(daysUntilDue('2026-11-23T23:00:00.000Z', now)).toBe(0);
    expect(daysUntilDue('2026-11-25T00:00:00.000Z', now)).toBe(2);
    expect(daysUntilDue(null, now)).toBeNull();
  });
});
