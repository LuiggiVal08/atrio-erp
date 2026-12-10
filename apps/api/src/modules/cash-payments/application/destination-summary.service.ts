import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';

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

/**
 * Convierte una cadena de fecha 'YYYY-MM-DD' interpretada como hora local en la zona
 * horaria dada, a un instante UTC que representa el inicio de ese día local.
 */
function dateStringToUtcStartOfDay(dateStr: string, timeZone: string): Date {
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7));
  const d = Number(dateStr.slice(8, 10));

  // Mediodía UTC del día sirve de referencia para calcular el offset de la zona
  const ref = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'shortOffset',
  }).formatToParts(ref);
  const offsetPart = parts.find((part) => part.type === 'timeZoneName')?.value; // ej: 'GMT-4'
  const offsetMatch = offsetPart?.match(/([+-])(\d{2}):(\d{2})/);
  const sign = offsetMatch?.[1] === '+' ? 1 : -1;
  const offsetHours = Number(offsetMatch?.[2] || 0);
  const offsetMinutes = Number(offsetMatch?.[3] || 0);
  const offsetMs = sign * (offsetHours * 3600000 + offsetMinutes * 60000);

  // Date.UTC(y, m-1, d, 0,0,0) es medianoche UTC del día. La medianoche local
  // ocurre en un instante distinto según el offset de la zona.
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - offsetMs);
}

/**
 * Parsea 'from' y 'to' (cadenas 'YYYY-MM-DD') como días locales en la zona
 * horaria del tenant y devuelve los instantes UTC de inicio y fin de rango.
 */
function parseMovementDateRangeInTimezone(
  from?: string,
  to?: string,
  timeZone: string = 'UTC',
): { start: Date | undefined; end: Date | undefined } {
  const start = from ? dateStringToUtcStartOfDay(from, timeZone) : undefined;
  const end = to
    ? new Date(dateStringToUtcStartOfDay(to, timeZone).getTime() + DAY_MS - 1)
    : undefined;

  if (start && end && start > end) {
    throw new BadRequestException('Invalid date range');
  }
  return { start, end };
}

/**
 * Fin del día local en la zona horaria dada, expresado como instante UTC.
 * date es cualquier instante UTC; se interpreta su fecha local en la zona y
 * se devuelve el último milisegundo de ese día local como fecha UTC.
 */
function endOfDayInTz(date: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const y = Number(parts.find((p) => p.type === 'year')!.value);
  const m = Number(parts.find((p) => p.type === 'month')!.value);
  const day = Number(parts.find((p) => p.type === 'day')!.value);
  return new Date(Date.UTC(y, m - 1, day, 23, 59, 59, 999));
}

@Injectable()
export class DestinationSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(tenantId: string, from?: string, to?: string): Promise<DestinationSummary> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true, timezone: true },
    });
    const timeZone = tenant?.timezone ?? 'UTC';

    if (from && to && from > to) {
      throw new BadRequestException('Invalid date range');
    }

    const endDate = to
      ? new Date(dateStringToUtcStartOfDay(to, timeZone).getTime() + DAY_MS - 1)
      : endOfDayInTz(new Date(), timeZone);
    const startDate = from
      ? dateStringToUtcStartOfDay(from, timeZone)
      : new Date(endDate.getTime() - 29 * DAY_MS);

    const [rows] = await Promise.all([
      this.prisma.$queryRaw<RawRow[]>`
        SELECT TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE ${timeZone}), 'YYYY-MM-DD') AS day,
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
          AND created_at >= ${startDate}
          AND created_at <= ${endDate}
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

    const firstDay = dayKey(startDate);
    const lastDay = dayKey(endDate);
    const days: DestinationDay[] = [];
    const startTime = new Date(startDate).getTime();
    const endTime = new Date(endDate).getTime();
    for (let current = startTime; current <= endTime; current += DAY_MS) {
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
        from: firstDay,
        to: lastDay,
      },
      totals,
      days,
    };
  }
}
