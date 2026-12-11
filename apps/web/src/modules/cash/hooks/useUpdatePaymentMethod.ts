import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

import type { PaymentDestinationType, PaymentMethodType } from './usePaymentMethods';

export interface UpdatePaymentMethodInput {
  id: string;
  data: {
    name: string;
    type: PaymentMethodType;
    destinationType?: PaymentDestinationType;
    commissionRate: number | null;
    isActive: boolean;
    defaultAccountId?: string | null;
    defaultWalletId?: string | null;
    applyTransactionTax?: boolean;
    transactionTaxId?: string | null;
  };
}

export function useUpdatePaymentMethod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: UpdatePaymentMethodInput) => {
      const res = await api.patch(`/cash-payments/payment-methods/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payment-methods'] });
    },
  });
}
