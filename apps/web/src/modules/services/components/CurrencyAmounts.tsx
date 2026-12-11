import { formatMoney } from '@/shared/lib/format';

import type { CurrencyAmount } from '../lib/service-debts';

export function CurrencyAmounts({
  amounts,
  fallbackCurrency,
  locale,
  className = '',
}: {
  amounts: CurrencyAmount[];
  fallbackCurrency: string;
  locale: string;
  className?: string;
}) {
  const text =
    amounts.length === 0
      ? formatMoney(0, fallbackCurrency, 2, locale)
      : amounts.map((amount) => formatMoney(amount.amount, amount.currency, 2, locale)).join(' · ');

  return (
    <span className={`block min-w-0 truncate tabular-nums ${className}`} title={text}>
      {text}
    </span>
  );
}
