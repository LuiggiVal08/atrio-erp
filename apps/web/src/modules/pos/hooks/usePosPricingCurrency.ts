import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { normalizeCurrency } from '@/shared/lib/currency';

import { usePosBranchId } from './usePosBranchId';

export function usePosPricingCurrency() {
  const branchId = usePosBranchId();
  const pricing = usePricingCurrency(branchId);
  const baseCurrency = useBaseCurrency();
  return {
    branchId,
    data: pricing.data,
    documentCurrency: normalizeCurrency(pricing.data?.baseCurrency, baseCurrency),
  };
}
