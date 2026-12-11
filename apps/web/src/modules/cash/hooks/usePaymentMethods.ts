import { useQuery } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export type PaymentMethodType = 'CASH' | 'TRANSFER' | 'CARD_POS' | 'DIGITAL' | 'OTHER';
export type PaymentDestinationType = 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'WALLET';

export interface PaymentMethod {
  id: string;
  name: string;
  type: PaymentMethodType;
  destinationType?: PaymentDestinationType;
  commissionRate: number | null;
  defaultAccountId?: string | null;
  defaultWalletId?: string | null;
  defaultDestinationCurrency?: string | null;
  isActive: boolean;
  isSystem?: boolean;
  linkedDestinationInactive?: boolean;
  applyTransactionTax?: boolean;
  transactionTaxId?: string | null;
}

export function usePaymentMethods() {
  return useQuery<PaymentMethod[]>({
    queryKey: ['payment-methods'],
    queryFn: async () => {
      const res = await api.get('/cash-payments/payment-methods');
      return res.data?.data || res.data?.items || res.data || [];
    },
  });
}
