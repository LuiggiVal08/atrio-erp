import { useQuery } from '@tanstack/react-query';
import api from '@/shared/lib/api/client';
import { listQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';

export type DestinationType = 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'WALLET';

export interface DestinationDay {
  date: string;
  cash: number;
  bank: number;
  wallet: number;
  total: number;
}

export interface DestinationSummary {
  currency: string;
  period: { from: string; to: string };
  totals: {
    gross: number;
    deductions: number;
    net: number;
    cash: number;
    bank: number;
    wallet: number;
  };
  days: DestinationDay[];
}

export function useDestinationSummary(
  from: string,
  to: string,
  options?: { enabled?: boolean },
) {
  return useQuery<DestinationSummary>({
    queryKey: ['cash', 'destination-summary', from, to],
    queryFn: async () => {
      const res = await api.get('/cash-payments/destination-summary', {
        params: { from, to },
      });
      return res.data;
    },
    enabled: options?.enabled ?? true,
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}
