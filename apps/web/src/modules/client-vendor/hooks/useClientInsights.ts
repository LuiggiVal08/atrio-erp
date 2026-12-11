import { useQuery } from '@tanstack/react-query';

import { txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface ClientInsights {
  summary: {
    totalOrders: number;
    totalSpent: number;
    averageTicket: number;
    firstPurchaseAt: string | null;
    lastPurchaseAt: string | null;
    daysSinceLastPurchase: number | null;
    purchaseFrequencyPerMonth: number;
    interactions: number;
    lastInteractionAt: string | null;
  };
  preferences: {
    categories: { name: string; quantity: number }[];
    brands: { name: string; quantity: number }[];
  };
  recentOrders: {
    id: string;
    documentNumber: string;
    date: string;
    total: number;
    currency: string;
    status: string;
  }[];
  topProducts: {
    product: string;
    sku: string;
    quantity: number;
    total: number;
  }[];
  campaigns: {
    available: boolean;
    total: number;
  };
}

export function useClientInsights(clientId: string | null, enabled = true) {
  return useQuery<ClientInsights>({
    queryKey: ['client-vendor', 'client-insights', clientId],
    queryFn: async () => {
      const res = await api.get(`/client-vendor/clients/${clientId}/insights`);
      return res.data;
    },
    enabled: enabled && !!clientId,
    ...txQueryOptions(),
  });
}
