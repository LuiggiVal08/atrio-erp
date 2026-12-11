import { useMemo } from 'react';

import {
  useTenantCurrencies,
  type TenantCurrency,
} from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { normalizeCurrency } from '@/shared/lib/currency';

import { useCashDenominations, type CashDenomination } from './useCashSession';

export function buildCashCurrencyOptions(
  baseCurrency: string,
  currencies: TenantCurrency[],
  denominations: CashDenomination[],
) {
  const normalizedBaseCurrency = normalizeCurrency(baseCurrency, '');
  const uniqueCurrencies = new Set<string>(normalizedBaseCurrency ? [normalizedBaseCurrency] : []);
  const handledCurrencies = new Set<string>(uniqueCurrencies);

  for (const currency of currencies) {
    if (!(currency.isBase || currency.isEnabled)) continue;
    const normalizedCurrency = normalizeCurrency(currency.currency, '');
    if (!normalizedCurrency) continue;
    uniqueCurrencies.add(normalizedCurrency);
    handledCurrencies.add(normalizedCurrency);
  }

  const orderedCurrencies = [...uniqueCurrencies];
  const denominationOptions: Record<string, number[]> = Object.fromEntries(
    orderedCurrencies.map((currency) => [currency, []]),
  );
  for (const denomination of denominations) {
    if (denomination.isActive === false) continue;
    const currency = normalizeCurrency(denomination.currency, '');
    if (!currency || !handledCurrencies.has(currency) || !denominationOptions[currency]) continue;
    denominationOptions[currency].push(denomination.denomValue);
  }
  for (const values of Object.values(denominationOptions)) values.sort((a, b) => b - a);

  return { currencies: orderedCurrencies, denominationOptions };
}

export function useCashCurrencyOptions() {
  const baseCurrency = useBaseCurrency();
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const { data: denominations = [] } = useCashDenominations();

  const options = useMemo(
    () => buildCashCurrencyOptions(baseCurrency, tenantCurrencies, denominations),
    [baseCurrency, tenantCurrencies, denominations],
  );

  return { baseCurrency, ...options };
}
