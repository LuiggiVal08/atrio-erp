import { describe, expect, it, vi } from 'vitest';

import {
  enablePricingCurrencyIfNeeded,
  getPricingCurrencyOptions,
  type EffectiveCurrency,
  type TenantCurrency,
} from '@/modules/localization/hooks/useCurrencyConfig';

const tenantCurrency = (currency: string, isEnabled: boolean): TenantCurrency => ({
  id: currency,
  tenantId: 'tenant-1',
  currency,
  isBase: false,
  isEnabled,
  displayOrder: 10,
});

const effectiveCurrency = (currency: string, isEnabled: boolean): EffectiveCurrency => ({
  currency,
  isBase: false,
  isEnabled,
  displayOrder: 10,
});

describe('pricing currency catalog', () => {
  it('offers any supported currency in the pricing selector', () => {
    const options = getPricingCurrencyOptions(
      [tenantCurrency('ARS', false), tenantCurrency('MXN', false), tenantCurrency('CLP', false)],
      'es',
    );

    expect(options.map((option) => option.value)).toEqual(['ARS', 'MXN', 'CLP']);
    expect(options[0].label).toContain('Peso argentino');
    expect(options[1].label).toContain('Peso mexicano');
    expect(options[2].label).toContain('Peso chileno');
  });

  it('auto-enables tenant and branch before using a new pricing currency', async () => {
    const enableTenant = vi.fn(async (_currency: string) => undefined);
    const enableBranch = vi.fn(async (_branchId: string, _currency: string) => undefined);

    await enablePricingCurrencyIfNeeded({
      currency: 'ARS',
      baseCurrency: 'VES',
      currencies: [tenantCurrency('ARS', false)],
      effective: [effectiveCurrency('ARS', false)],
      branchId: 'branch-1',
      enableTenant,
      enableBranch,
    });

    expect(enableTenant).toHaveBeenCalledWith('ARS');
    expect(enableBranch).toHaveBeenCalledWith('branch-1', 'ARS');
  });

  it('does not enable a currency that is already available', async () => {
    const enableTenant = vi.fn(async (_currency: string) => undefined);
    const enableBranch = vi.fn(async (_branchId: string, _currency: string) => undefined);

    await enablePricingCurrencyIfNeeded({
      currency: 'MXN',
      baseCurrency: 'VES',
      currencies: [tenantCurrency('MXN', true)],
      effective: [effectiveCurrency('MXN', true)],
      branchId: 'branch-1',
      enableTenant,
      enableBranch,
    });

    expect(enableTenant).not.toHaveBeenCalled();
    expect(enableBranch).not.toHaveBeenCalled();
  });
});
