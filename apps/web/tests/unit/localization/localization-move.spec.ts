import { describe, expect, it } from 'vitest';

import * as currencyRateHooks from '@/modules/localization/hooks/useCurrencyRates';
import * as taxHooks from '@/modules/localization/hooks/useTaxes';
import { CurrencyRateListView } from '@/modules/localization/views/CurrencyRateListView';
import { FiscalConfigView } from '@/modules/localization/views/FiscalConfigView';

describe('localization module boundary', () => {
  it('exposes the fiscal and currency rate building blocks from the localization module', () => {
    expect(typeof FiscalConfigView).toBe('function');
    expect(typeof CurrencyRateListView).toBe('function');
    expect(typeof currencyRateHooks.useCurrencyRates).toBe('function');
    expect(typeof currencyRateHooks.useCreateCurrencyRate).toBe('function');
    expect(typeof currencyRateHooks.useSyncCurrencyRate).toBe('function');
    expect(typeof taxHooks.useTaxes).toBe('function');
    expect(typeof taxHooks.useCreateTax).toBe('function');
    expect(typeof taxHooks.useDeleteTax).toBe('function');
  });
});
