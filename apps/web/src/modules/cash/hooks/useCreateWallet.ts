import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export function useCreateWallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      provider: 'ZELLE' | 'ZINLI' | 'PAYPAL' | 'OTHER';
      reference?: string;
      currency: string;
      isActive: boolean;
    }) => {
      const res = await api.post('/cash-payments/wallets', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
    },
  });
}
