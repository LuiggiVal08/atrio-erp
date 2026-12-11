import { describe, expect, it } from 'vitest';

import en from '../../../src/i18n/en.json';
import es from '../../../src/i18n/es.json';
import { t } from '../../../src/i18n/i18n';

const keys = [
  'services.active',
  'services.all',
  'services.allBranches',
  'services.amount',
  'services.amountLeft',
  'services.bankAccount',
  'services.billCount',
  'services.bills',
  'services.billsHint',
  'services.billsShort',
  'services.branch',
  'services.branchesWithDebt',
  'services.cashRegister',
  'services.catalog',
  'services.catalogHint',
  'services.catalogShort',
  'services.companyWide',
  'services.createBill',
  'services.createBillError',
  'services.createService',
  'services.createServiceError',
  'services.currency',
  'services.defaultAmount',
  'services.destination',
  'services.dueDate',
  'services.dueInDays',
  'services.dueOverdue',
  'services.dueToday',
  'services.emptyBills',
  'services.emptyServices',
  'services.externalHint',
  'services.inactive',
  'services.name',
  'services.newBill',
  'services.newService',
  'services.newServiceOption',
  'services.nextCharge',
  'services.nextDue',
  'services.noDebt',
  'services.noDebtHint',
  'services.noDueDate',
  'services.notes',
  'services.overdue',
  'services.overdueAmount',
  'services.overview',
  'services.overviewHint',
  'services.overviewShort',
  'services.paid',
  'services.pay',
  'services.payError',
  'services.paymentAmount',
  'services.paymentMethod',
  'services.pending',
  'services.period',
  'services.periodicity',
  'services.quickPay',
  'services.quickPayHint',
  'services.quickPayShort',
  'services.reference',
  'services.remaining',
  'services.searchService',
  'services.selectBill',
  'services.selectService',
  'services.service',
  'services.serviceAmount',
  'services.servicesWithDebt',
  'services.status',
  'services.title',
  'services.totalDebt',
  'services.viewBills',
  'services.wallet',
];

describe('services i18n', () => {
  it.each(['es', 'en'] as const)('defines every services key in %s', (locale) => {
    const catalog = locale === 'es' ? es : en;
    for (const key of keys) {
      const value = key.split('.').reduce<any>((node, part) => node?.[part], catalog);
      expect(typeof value, `${locale}: ${key}`).toBe('string');
    }
  });

  it.each(['es', 'en'] as const)(
    't() resolves keys instead of returning the key in %s',
    (locale) => {
      for (const key of keys) {
        expect(t(key, locale), `${locale}: ${key}`).not.toBe(key);
      }
    },
  );

  it('exposes the sidebar entry', () => {
    expect(t('sidebar.services.label', 'es')).toBe('Servicios');
    expect(t('sidebar.services.label', 'en')).toBe('Services');
  });
});
