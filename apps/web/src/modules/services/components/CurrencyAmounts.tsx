import { formatMoney } from '@/shared/lib/format';
import type { CurrencyAmount } from '../lib/service-debts';

export function CurrencyAmounts({
  amounts,
  fallbackCurrency,
  locale,
  emphasis = false,
}: {
  amounts: CurrencyAmount[];
  fallbackCurrency: string;
  locale: string;
  emphasis?: boolean;
}) {
  return (
    <span className={`tabular-nums ${emphasis ? 'text-text-primary' : 'text-text-secondary'}`}>
      {amounts.length === 0
        ? formatMoney(0, fallbackCurrency, 2, locale)
        : amounts.map((amount) => formatMoney(amount.amount, amount.currency, 2, locale)).join(' · ')}
    </span>
  );
}
