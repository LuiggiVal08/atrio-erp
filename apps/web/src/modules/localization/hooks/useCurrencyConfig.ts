import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';
import { getCurrencyLabel } from '@/shared/lib/currency';

export interface TenantCurrency {
  id: string;
  tenantId: string;
  currency: string;
  isBase: boolean;
  isEnabled: boolean;
  displayOrder: number;
}

export interface EffectiveCurrency {
  currency: string;
  isBase: boolean;
  isEnabled: boolean;
  displayOrder: number;
}

export interface PricingCurrency {
  baseCurrency: string;
  currency: string;
  source: 'base' | 'tenant' | 'branch';
}

export interface BaseCurrencyChangePreview {
  tenantId: string;
  fromCurrency: string;
  toCurrency: string;
  pivotCurrency: string | null;
  rate: number;
  rateUsages: Array<{
    id: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: string;
    source: string;
    direction: 'direct' | 'inverse';
    appliedRate: number;
  }>;
  maxRateAgeDays: number;
  affectedCounts: {
    products: number;
    productCostHistory: number;
    productSupplier: number;
  };
}

export interface EnablePricingCurrencyInput {
  currency: string;
  baseCurrency: string;
  currencies: TenantCurrency[];
  effective: EffectiveCurrency[];
  branchId?: string;
  enableTenant: (currency: string) => Promise<unknown>;
  enableBranch: (branchId: string, currency: string) => Promise<unknown>;
}

export function pricingCurrencyHintKey(source: PricingCurrency['source']): string {
  return source === 'base'
    ? 'settings.currencies.singleCurrencyHint'
    : 'settings.currencies.referenceCurrencyHint';
}

export function getPricingCurrencyOptions(currencies: TenantCurrency[], locale: string) {
  return currencies.map((currency) => ({
    value: currency.currency,
    label: getCurrencyLabel(currency.currency, locale),
  }));
}

export async function enablePricingCurrencyIfNeeded(input: EnablePricingCurrencyInput) {
  const { currency, baseCurrency, currencies, effective, branchId, enableTenant, enableBranch } =
    input;
  if (currency === baseCurrency) return;
  const tenantEnabled = currencies.some(
    (row) => row.currency === currency && (row.isBase || row.isEnabled),
  );
  if (!tenantEnabled) await enableTenant(currency);
  if (branchId) {
    const branchEnabled = effective.some(
      (row) => row.currency === currency && (row.isBase || row.isEnabled),
    );
    if (!branchEnabled) await enableBranch(branchId, currency);
  }
}

export function useTenantCurrencies() {
  return useQuery<TenantCurrency[]>({
    queryKey: ['tenant-currencies'],
    queryFn: async () => {
      const res = await api.get('/localization/currencies');
      return res.data ?? [];
    },
    ...refQueryOptions(),
  });
}

export function useEffectiveCurrencies(branchId?: string | null) {
  return useQuery<EffectiveCurrency[]>({
    queryKey: ['effective-currencies', branchId ?? null],
    queryFn: async () => {
      const res = await api.get('/localization/currencies', {
        params: branchId ? { branchId } : undefined,
      });
      return res.data ?? [];
    },
    ...refQueryOptions(),
    enabled: Boolean(branchId),
  });
}

export function usePricingCurrency(branchId?: string | null) {
  return useQuery<PricingCurrency>({
    queryKey: ['pricing-currency', branchId ?? null],
    queryFn: async () => {
      const res = await api.get('/localization/pricing-currency', {
        params: branchId ? { branchId } : undefined,
      });
      return res.data;
    },
    ...refQueryOptions(),
  });
}

export function useSetPricingCurrency() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { currency: string | null; branchId?: string }) => {
      const res = await api.put('/localization/pricing-currency', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-currency'] });
      queryClient.invalidateQueries({ queryKey: ['pos-product-search'] });
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
    },
  });
}

export function useSetTenantCurrency() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { currency: string; isEnabled: boolean; displayOrder?: number }) => {
      const { currency, ...body } = data;
      const res = await api.put(`/localization/currencies/${currency}`, body);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant-currencies'] });
      queryClient.invalidateQueries({ queryKey: ['effective-currencies'] });
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
    },
  });
}

export function useSetBaseCurrency() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (currency: string) => {
      const res = await api.put(`/localization/currencies/base/${currency}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant-currencies'] });
      queryClient.invalidateQueries({ queryKey: ['tenant'] });
    },
  });
}

export function useSetBranchCurrency() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { branchId: string; currency: string; isEnabled: boolean }) => {
      const res = await api.put(
        `/localization/branches/${data.branchId}/currencies/${data.currency}`,
        {
          isEnabled: data.isEnabled,
        },
      );
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['effective-currencies', variables.branchId] });
    },
  });
}

export function useBaseCurrencyChangePreview(
  input: { target: string; pivotCurrency?: string } | null,
) {
  return useQuery<BaseCurrencyChangePreview>({
    queryKey: ['base-currency-change-preview', input?.target ?? null, input?.pivotCurrency ?? null],
    queryFn: async () => {
      const res = await api.post('/localization/currencies/base/preview', {
        target: input?.target,
        ...(input?.pivotCurrency ? { pivotCurrency: input.pivotCurrency } : {}),
      });
      return res.data;
    },
    enabled: Boolean(input?.target),
    staleTime: 0,
  });
}

export function useChangeBaseCurrency() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      target: string;
      expectedBase: string;
      confirm: boolean;
      pivotCurrency?: string;
    }) => {
      const res = await api.put(`/localization/currencies/base/${input.target}`, {
        expectedBase: input.expectedBase,
        confirm: input.confirm,
        ...(input.pivotCurrency ? { pivotCurrency: input.pivotCurrency } : {}),
      });
      return res.data;
    },
    onSuccess: () => {
      for (const key of [
        ['tenant'],
        ['tenant-currencies'],
        ['effective-currencies'],
        ['pricing-currency'],
        ['inventory'],
        ['pos-product-search'],
        ['reports', 'dashboard'],
      ]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}
