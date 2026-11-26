import { useMemo } from 'react';
import { useCashDenominations, type CashDenomination } from './useCashSession';
import { useTenantCurrencies, type TenantCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { normalizeCurrency } from '@/shared/lib/currency';

export function buildCashCurrencyOptions(
  baseCurrency: string,
  currencies: TenantCurrency[],
  denominations: CashDenomination[],
) {
  const uniqueCurrencies = new Set<string>([normalizeCurrency(baseCurrency, '')]);
  for (const currency of currencies) uniqueCurrencies.add(normalizeCurrency(currency.currency, ''));
  for (const denomination of denominations) uniqueCurrencies.add(normalizeCurrency(denomination.currency, ''));
  uniqueCurrencies.delete('');

  const orderedCurrencies = [...uniqueCurrencies];
  const denominationOptions: Record<string, number[]> = Object.fromEntries(
    orderedCurrencies.map((currency) => [currency, []]),
  );
  for (const denomination of denominations) {
    const currency = normalizeCurrency(denomination.currency, '');
    if (!currency || !denominationOptions[currency]) continue;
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
