import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { normalizeCurrency } from '@/shared/lib/currency';

export function useReferenceCurrency(): string {
  const baseCurrency = useBaseCurrency();
  const { data: pricing } = usePricingCurrency();
  return normalizeCurrency(pricing?.currency, baseCurrency);
}
