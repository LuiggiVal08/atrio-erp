export const CASH_REPORT_TYPES = ['X', 'Z'] as const;

export type CashReportType = (typeof CASH_REPORT_TYPES)[number];

export function isCashReportType(value: unknown): value is CashReportType {
  return value === 'X' || value === 'Z';
}

function pad(value: number, size: number): string {
  return String(value).padStart(size, '0');
}

function formatDateStamp(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;
}

export function normalizeRegisterCode(code: string | null | undefined): string {
  const normalized = (code ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized.length > 0 ? normalized : 'CAJA';
}

export function buildZReportNumber(input: {
  registerCode?: string | null;
  date: Date;
  sequence: number;
}): string {
  return `Z-${normalizeRegisterCode(input.registerCode)}-${formatDateStamp(input.date)}-${pad(input.sequence, 6)}`;
}
