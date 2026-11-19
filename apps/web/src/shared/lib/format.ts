const DEFAULT_LOCALE = 'en-US';

export function formatNumber(value: number, fractionDigits = 2, locale: string = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatMoney(value: number, currency?: string | null, fractionDigits = 2, locale: string = DEFAULT_LOCALE): string {
  const formatted = formatNumber(value, fractionDigits, locale);
  return currency ? `${currency} ${formatted}` : formatted;
}

export function formatRate(value: number, fractionDigits = 6, locale: string = DEFAULT_LOCALE): string {
  return formatNumber(value, fractionDigits, locale);
}
