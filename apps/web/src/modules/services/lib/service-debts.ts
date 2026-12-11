import type { ServiceBill, ServiceItem } from '../hooks/useServices';

export interface CurrencyAmount {
  currency: string;
  amount: number;
}

export interface ServiceDebtRow {
  serviceId: string;
  serviceName: string;
  periodicity: string | null;
  branchId: string | null;
  branchName: string;
  bills: ServiceBill[];
  billCount: number;
  balanceByCurrency: CurrencyAmount[];
  nextDueDate: string | null;
  daysUntilDue: number | null;
  status: 'PENDING' | 'OVERDUE';
  firstBillId: string;
}

export interface ServiceDebtGroup {
  branchId: string | null;
  branchName: string;
  rows: ServiceDebtRow[];
  balanceByCurrency: CurrencyAmount[];
  overdueByCurrency: CurrencyAmount[];
  billCount: number;
}

export interface NextServiceBill {
  id: string;
  serviceName: string;
  branchName: string;
  dueDate: string;
  balance: number;
  currency: string;
  daysUntilDue: number;
}

export interface ServiceDebtSummary {
  groups: ServiceDebtGroup[];
  balanceByCurrency: CurrencyAmount[];
  overdueByCurrency: CurrencyAmount[];
  serviceCount: number;
  billCount: number;
  nextBill: NextServiceBill | null;
}

const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function daysUntilDue(dueDate: string | null, now: Date = new Date()): number | null {
  if (!dueDate) return null;
  const [datePart] = dueDate.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  if (!year || !month || !day) return null;
  const due = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export function serviceDueLabel(days: number | null, t: (key: string) => string): string {
  if (days === null) return t('services.noDueDate');
  if (days < 0) return `${Math.abs(days)} ${t('services.dueOverdue')}`;
  if (days === 0) return t('services.dueToday');
  return `${days} ${t('services.dueInDays')}`;
}

function sortAmounts(amounts: CurrencyAmount[], preferredCurrency: string): CurrencyAmount[] {
  return amounts.sort((a, b) => {
    if (a.currency === preferredCurrency) return -1;
    if (b.currency === preferredCurrency) return 1;
    return a.currency.localeCompare(b.currency);
  });
}

function currencyAmounts(bills: ServiceBill[], preferredCurrency: string): CurrencyAmount[] {
  const totals = new Map<string, number>();
  for (const bill of bills) {
    if (bill.balance <= 0) continue;
    totals.set(bill.currency, roundMoney((totals.get(bill.currency) ?? 0) + bill.balance));
  }
  return sortAmounts(
    [...totals].map(([currency, amount]) => ({ currency, amount })),
    preferredCurrency,
  );
}

function byDueDate(a: ServiceBill, b: ServiceBill): number {
  return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.id.localeCompare(b.id);
}

export function buildServiceDebtSummary(
  bills: ServiceBill[],
  services: ServiceItem[],
  branches: Array<{ id: string; name: string }>,
  now: Date = new Date(),
  preferredCurrency = '',
  companyLabel = 'Empresa',
): ServiceDebtSummary {
  const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]));
  const servicesById = new Map(services.map((service) => [service.id, service]));
  const outstanding = bills.filter((bill) => bill.balance > 0 && bill.status !== 'PAID');

  const rows = new Map<string, ServiceDebtRow>();
  for (const bill of outstanding) {
    const service = servicesById.get(bill.serviceId);
    const branchId = bill.branchId ?? service?.branchId ?? null;
    const branchName = branchId
      ? (branchNames.get(branchId) ?? bill.branchName ?? service?.branchName ?? companyLabel)
      : companyLabel;
    const key = `${branchId ?? 'company'}::${bill.serviceId}`;
    const existing = rows.get(key);
    if (existing) {
      existing.bills.push(bill);
      continue;
    }
    rows.set(key, {
      serviceId: bill.serviceId,
      serviceName: service?.name ?? bill.serviceName,
      periodicity: service?.periodicity ?? null,
      branchId,
      branchName,
      bills: [bill],
      billCount: 0,
      balanceByCurrency: [],
      nextDueDate: null,
      daysUntilDue: null,
      status: 'PENDING',
      firstBillId: bill.id,
    });
  }

  const preparedRows = [...rows.values()].map((row) => {
    const sortedBills = [...row.bills].sort(byDueDate);
    const firstBill = sortedBills[0];
    const days = daysUntilDue(firstBill.dueDate, now);
    return {
      ...row,
      bills: sortedBills,
      billCount: sortedBills.length,
      balanceByCurrency: currencyAmounts(sortedBills, preferredCurrency),
      nextDueDate: firstBill.dueDate,
      daysUntilDue: days,
      status: sortedBills.some(
        (bill) => bill.effectiveStatus === 'OVERDUE' || (daysUntilDue(bill.dueDate, now) ?? 0) < 0,
      )
        ? ('OVERDUE' as const)
        : ('PENDING' as const),
      firstBillId: firstBill.id,
    };
  });

  const grouped = new Map<string, ServiceDebtGroup>();
  for (const row of preparedRows) {
    const key = row.branchId ?? 'company';
    const existing = grouped.get(key);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    grouped.set(key, {
      branchId: row.branchId,
      branchName: row.branchName,
      rows: [row],
      balanceByCurrency: [],
      overdueByCurrency: [],
      billCount: 0,
    });
  }

  const groups = [...grouped.values()]
    .map((group) => ({
      ...group,
      rows: group.rows.sort(
        (a, b) =>
          (a.nextDueDate ?? '9999').localeCompare(b.nextDueDate ?? '9999') ||
          a.serviceName.localeCompare(b.serviceName),
      ),
      balanceByCurrency: currencyAmounts(
        group.rows.flatMap((row) => row.bills),
        preferredCurrency,
      ),
      overdueByCurrency: currencyAmounts(
        group.rows
          .flatMap((row) => row.bills)
          .filter(
            (bill) =>
              bill.effectiveStatus === 'OVERDUE' || (daysUntilDue(bill.dueDate, now) ?? 0) < 0,
          ),
        preferredCurrency,
      ),
      billCount: group.rows.reduce((total, row) => total + row.billCount, 0),
    }))
    .sort((a, b) => {
      if ((a.branchId === null) !== (b.branchId === null)) return a.branchId === null ? 1 : -1;
      return a.branchName.localeCompare(b.branchName);
    });

  const nextBillCandidate = [...outstanding].filter((bill) => bill.dueDate).sort(byDueDate)[0];
  const nextBill = nextBillCandidate
    ? {
        id: nextBillCandidate.id,
        serviceName:
          servicesById.get(nextBillCandidate.serviceId)?.name ?? nextBillCandidate.serviceName,
        branchName:
          (nextBillCandidate.branchId ?? servicesById.get(nextBillCandidate.serviceId)?.branchId)
            ? (branchNames.get(
                nextBillCandidate.branchId ??
                  servicesById.get(nextBillCandidate.serviceId)?.branchId ??
                  '',
              ) ??
              nextBillCandidate.branchName ??
              servicesById.get(nextBillCandidate.serviceId)?.branchName ??
              companyLabel)
            : companyLabel,
        dueDate: nextBillCandidate.dueDate as string,
        balance: nextBillCandidate.balance,
        currency: nextBillCandidate.currency,
        daysUntilDue: daysUntilDue(nextBillCandidate.dueDate, now) as number,
      }
    : null;

  return {
    groups,
    balanceByCurrency: currencyAmounts(outstanding, preferredCurrency),
    overdueByCurrency: currencyAmounts(
      outstanding.filter(
        (bill) => bill.effectiveStatus === 'OVERDUE' || (daysUntilDue(bill.dueDate, now) ?? 0) < 0,
      ),
      preferredCurrency,
    ),
    serviceCount: preparedRows.length,
    billCount: outstanding.length,
    nextBill,
  };
}
