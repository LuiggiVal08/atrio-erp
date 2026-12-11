import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export type SettlementMode = 'SAME_AS_INVOICE' | 'BASE_CURRENCY' | 'ALTERNATE_CURRENCY';
export type RateBasis = 'INVOICE_RATE' | 'OFFICIAL_AT_PAYMENT';

export interface PartnerPaymentCurrency {
  id: string;
  partnerId: string;
  currency: string;
  settlementCurrency: string;
  settlementMode: SettlementMode;
  rateBasis: RateBasis;
  isEnabled: boolean;
  appliesIgtf: boolean;
  requiresRateReason: boolean;
}

export function usePartnerPaymentCurrencies(partnerId?: string | null) {
  return useQuery<PartnerPaymentCurrency[]>({
    queryKey: ['partner-payment-currencies', partnerId ?? null],
    queryFn: async () => {
      const res = await api.get(`/purchasing/partners/${partnerId}/payment-currencies`);
      return res.data ?? [];
    },
    ...refQueryOptions(),
    enabled: Boolean(partnerId),
  });
}

export function useUpsertPartnerPaymentCurrency(partnerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      currency: string;
      settlementCurrency?: string;
      settlementMode: SettlementMode;
      rateBasis: RateBasis;
      isEnabled?: boolean;
      appliesIgtf?: boolean;
      requiresRateReason?: boolean;
    }) => {
      const res = await api.put(
        `/purchasing/partners/${partnerId}/payment-currencies/${data.currency}`,
        data,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partner-payment-currencies', partnerId] });
    },
  });
}

export function useDeletePartnerPaymentCurrency(partnerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { currency: string; settlementCurrency?: string }) => {
      const suffix = data.settlementCurrency
        ? `/${encodeURIComponent(data.settlementCurrency)}`
        : '';
      const res = await api.delete(
        `/purchasing/partners/${partnerId}/payment-currencies/${encodeURIComponent(data.currency)}${suffix}`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partner-payment-currencies', partnerId] });
    },
  });
}
