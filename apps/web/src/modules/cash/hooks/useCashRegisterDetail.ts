import { useQuery } from '@tanstack/react-query';

import { listQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface CashRegisterDetail {
  register: {
    id: string;
    name: string;
    location: string;
    currency: string;
    balance: number;
    isActive: boolean;
  };
  session: null | {
    id: string;
    status: string;
    openedAt: string;
    openingBalance: number;
    closingBalance: number | null;
    user: null | { id: string; name: string; email: string };
  };
  previousClosing: null | {
    closedAt: string | null;
    closingDenominations: Record<string, Record<string, number>>;
  };
  totals: {
    openingBalance: number;
    cashPayments: number;
    cashOut: number;
    expectedCash: number;
    expectedCashBase: number;
    expectedCashByCurrency: Record<string, number>;
    ratesToBase: Record<string, number>;
    unpricedCurrencies: string[];
    digitalBase: number;
    currentBalance: number;
    payments: Array<{ method: string; currency: string; amount: number; baseAmount: number }>;
    digitalByCurrency: Array<{ currency: string; amount: number; baseAmount: number }>;
    cashByCurrency: Array<{ currency: string; amount: number }>;
    cashPaymentsByCurrency: Array<{ currency: string; amount: number }>;
    cashOutByCurrency: Array<{ currency: string; amount: number }>;
    destinationBreakdown: Array<{
      destinationType: 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'WALLET';
      destinationId: string | null;
      destinationName: string | null;
      currency: string;
      amount: number;
      baseAmount: number;
    }>;
  };
  movements: Array<{
    id: string;
    type: 'in' | 'out';
    amount: number;
    currency: string;
    exchangeRate: number;
    baseAmount: number;
    igtfAmount?: number | null;
    igtfBaseAmount?: number | null;
    paymentMethod: string;
    description: string | null;
    category?: string | null;
    receiptName?: string | null;
    createdAt: string;
  }>;
}

export function useCashRegisterDetail(registerId: string | null) {
  return useQuery<CashRegisterDetail>({
    queryKey: ['cash-register-detail', registerId],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/registers/${registerId}/detail`);
      return res.data?.data || res.data;
    },
    enabled: !!registerId,
    refetchInterval: 10_000,
    ...listQueryOptions(),
  });
}
