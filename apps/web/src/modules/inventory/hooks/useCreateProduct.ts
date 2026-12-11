import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      data: ReturnType<typeof import('@/shared/validation/product').productPayload>,
    ) => {
      const res = await api.post('/inventory/products', data);
      return res.data;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['product'] }),
      ]),
  });
}
