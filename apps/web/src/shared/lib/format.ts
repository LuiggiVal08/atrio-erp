import {
  getCurrencyDigits,
  getCurrencyLocale,
  getCurrencySymbol,
  normalizeCurrency,
} from './currency';

const DEFAULT_LOCALE = 'en-US';

export function formatNumber(
  value: number,
  fractionDigits = 2,
  locale: string = DEFAULT_LOCALE,
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatMoney(
  value: number,
  currency?: string | null,
  fractionDigits?: number,
  locale?: string,
): string {
  const code = normalizeCurrency(currency, '');
  const formatted = formatNumber(
    value,
    fractionDigits ?? getCurrencyDigits(code),
    locale ?? (code ? getCurrencyLocale(code) : DEFAULT_LOCALE),
  );
  const symbol = getCurrencySymbol(code);
  return symbol ? `${symbol} ${formatted}` : formatted;
}

export function formatRate(
  value: number,
  fractionDigits = 6,
  locale: string = DEFAULT_LOCALE,
): string {
  return formatNumber(value, fractionDigits, locale);
}
