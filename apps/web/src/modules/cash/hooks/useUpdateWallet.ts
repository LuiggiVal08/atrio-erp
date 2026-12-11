import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export function useUpdateWallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: {
        name: string;
        provider: 'ZELLE' | 'ZINLI' | 'PAYPAL' | 'OTHER';
        reference?: string;
        currency: string;
        isActive: boolean;
        deactivateLinkedPaymentMethods?: boolean;
      };
    }) => {
      const res = await api.patch(`/cash-payments/wallets/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['payment-methods'] });
    },
  });
}
