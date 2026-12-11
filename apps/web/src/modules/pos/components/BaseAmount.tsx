import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

import { formatMoney } from '../lib/format';

interface BaseAmountProps {
  amount: number;
  currency?: string;
  baseCurrency?: string;
  className?: string;
}

export function BaseAmount({ amount, currency, baseCurrency, className = '' }: BaseAmountProps) {
  const pricing = usePricingCurrency().data;
  const tenantBaseCurrency = useBaseCurrency();
  const effectiveCurrency = currency ?? pricing?.currency ?? tenantBaseCurrency;
  const effectiveBaseCurrency = baseCurrency ?? pricing?.baseCurrency ?? tenantBaseCurrency;

  if (effectiveCurrency === effectiveBaseCurrency) return null;

  return (
    <span className={`mt-0.5 block text-xs font-normal text-text-muted ${className}`}>
      ≈ {formatMoney(amount, effectiveBaseCurrency)}
    </span>
  );
}
