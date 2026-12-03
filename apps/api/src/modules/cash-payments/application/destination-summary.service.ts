import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { parseMovementDateRange } from './movement-date-filter.helper';

export const DESTINATION_TYPES = ['CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET'] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

export interface DestinationDay {
  date: string;
  cash: number;
  bank: number;
  wallet: number;
  total: number;
}

export interface DestinationSummary {
  currency: string;
  period: { from: string; to: string };
  totals: {
    gross: number;
    deductions: number;
    net: number;
    cash: number;
    bank: number;
    wallet: number;
  };
  days: DestinationDay[];
}

type RawRow = {
  day: string;
  destination_type: string;
  gross: number | bigint | null;
  deductions: number | bigint | null;
};

type DayAccumulator = {
  gross: number;
  deductions: number;
  cash: number;
  bank: number;
  wallet: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const toNumber = (value: number | bigint | null | undefined) => Number(value ?? 0);

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

@Injectable()
export class DestinationSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    tenantId: string,
    from?: string,
    to?: string,
  ): Promise<DestinationSummary> {
    const range = parseMovementDateRange(from, to);
    const end = range?.to ? new Date(range.to) : new Date();
    if (!range?.to) end.setHours(23, 59, 59, 999);
    const start = range?.from
      ? new Date(range.from)
      : new Date(end.getTime() - 29 * DAY_MS);
    if (!range?.from) start.setHours(0, 0, 0, 0);

    const [tenant, rows] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { baseCurrency: true } }),
      this.prisma.$queryRaw<RawRow[]>`
        SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
          destination_type,
          COALESCE(SUM(CASE
            WHEN COALESCE(line_type, 'PAYMENT') = 'PAYMENT'
            THEN COALESCE(NULLIF(base_amount, 0), amount * COALESCE(exchange_rate, 1))
            ELSE 0 END), 0) AS gross,
          COALESCE(SUM(CASE
            WHEN COALESCE(line_type, 'PAYMENT') IN ('CHANGE', 'REFUND')
            THEN COALESCE(NULLIF(base_amount, 0), amount * COALESCE(exchange_rate, 1))
            ELSE 0 END), 0) AS deductions
        FROM payment_lines
        WHERE tenant_id = ${tenantId}::uuid
          AND created_at BETWEEN ${start} AND ${end}
          AND COALESCE(line_type, 'PAYMENT') IN ('PAYMENT', 'CHANGE', 'REFUND')
          AND document_type IN ('sales_order', 'sales_invoice', 'service_bill')
          AND destination_type IN ('CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET')
        GROUP BY day, destination_type
      `,
    ]);

    const byDay = new Map<string, DayAccumulator>();
    for (const row of rows) {
      if (!DESTINATION_TYPES.includes(row.destination_type as DestinationType)) continue;
      const key = row.day.slice(0, 10);
      const current = byDay.get(key) ?? {
        gross: 0,
        deductions: 0,
        cash: 0,
        bank: 0,
        wallet: 0,
      };
      const gross = toNumber(row.gross);
      const deductions = toNumber(row.deductions);
      const net = Math.max(0, gross - deductions);
      current.gross += gross;
      current.deductions += deductions;
      if (row.destination_type === 'CASH_DRAWER') current.cash += net;
      if (row.destination_type === 'BANK_ACCOUNT') current.bank += net;
      if (row.destination_type === 'WALLET') current.wallet += net;
      byDay.set(key, current);
    }

    const firstDay = new Date(`${dayKey(start)}T00:00:00.000Z`).getTime();
    const lastDay = new Date(`${dayKey(end)}T00:00:00.000Z`).getTime();
    const days: DestinationDay[] = [];
    for (let current = firstDay; current <= lastDay; current += DAY_MS) {
      const date = new Date(current).toISOString().slice(0, 10);
      const values = byDay.get(date);
      const cash = round2(values?.cash ?? 0);
      const bank = round2(values?.bank ?? 0);
      const wallet = round2(values?.wallet ?? 0);
      days.push({
        date,
        cash,
        bank,
        wallet,
        total: round2(cash + bank + wallet),
      });
    }

    const totals = days.reduce(
      (sum, day) => ({
        cash: round2(sum.cash + day.cash),
        bank: round2(sum.bank + day.bank),
        wallet: round2(sum.wallet + day.wallet),
        net: round2(sum.net + day.total),
        gross: sum.gross,
        deductions: sum.deductions,
      }),
      { cash: 0, bank: 0, wallet: 0, net: 0, gross: 0, deductions: 0 },
    );
    for (const values of byDay.values()) {
      totals.gross = round2(totals.gross + values.gross);
      totals.deductions = round2(totals.deductions + values.deductions);
    }

    return {
      currency: tenant?.baseCurrency ?? 'VES',
      period: {
        from: dayKey(start),
        to: dayKey(end),
      },
      totals,
      days,
    };
  }
}
