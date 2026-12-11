import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

import type { PaymentDestinationType, PaymentMethodType } from './usePaymentMethods';

export function useCreatePaymentMethod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      type: PaymentMethodType;
      destinationType?: PaymentDestinationType;
      commissionRate?: number;
      defaultAccountId?: string | null;
      defaultWalletId?: string | null;
      applyTransactionTax?: boolean;
      transactionTaxId?: string | null;
    }) => {
      const res = await api.post('/cash-payments/payment-methods', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payment-methods'] });
    },
  });
}
