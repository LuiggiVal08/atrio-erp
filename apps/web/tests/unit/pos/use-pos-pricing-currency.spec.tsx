import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { usePosPricingCurrency } from '@/modules/pos/hooks/usePosPricingCurrency';

const fixtures = vi.hoisted(() => ({
  branchId: 'branch-1' as string | undefined,
  pricingCurrencyCalls: [] as Array<string | null>,
}));

vi.mock('@/modules/pos/hooks/usePosBranchId', () => ({
  usePosBranchId: () => fixtures.branchId,
}));

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  usePricingCurrency: (branchId?: string | null) => {
    fixtures.pricingCurrencyCalls.push(branchId ?? null);
    return { data: { baseCurrency: 'VES', currency: 'USD' } };
  },
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

describe('usePosPricingCurrency', () => {
  it('pide la moneda de precios con la sucursal activa y expone la moneda del documento', () => {
    const { result } = renderHook(() => usePosPricingCurrency());

    expect(fixtures.pricingCurrencyCalls).toContain('branch-1');
    expect(result.current.documentCurrency).toBe('VES');
    expect(result.current.branchId).toBe('branch-1');
  });
});
