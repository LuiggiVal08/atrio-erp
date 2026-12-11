import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export function useUpdateBankAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: {
        name: string;
        accountNumber: string;
        bankName: string;
        accountType: 'checking' | 'savings' | 'cash';
        currency: string;
        isActive: boolean;
        deactivateLinkedPaymentMethods?: boolean;
      };
    }) => {
      const res = await api.patch(`/cash-payments/bank-accounts/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['payment-methods'] });
    },
  });
}
