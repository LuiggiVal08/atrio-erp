import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface UpdateCashRegisterInput {
  name?: string;
  location?: string;
  branchId?: string;
  code?: string;
  currency?: string;
  isActive?: boolean;
}

export function useUpdateCashRegister(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: UpdateCashRegisterInput) => {
      const res = await api.patch(`/cash-payments/registers/${id}`, data);
      return res.data?.data || res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
      void queryClient.invalidateQueries({ queryKey: ['cash-register-detail', id] });
    },
  });
}
