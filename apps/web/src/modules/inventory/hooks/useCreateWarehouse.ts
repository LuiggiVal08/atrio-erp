import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

export function useCreateWarehouse() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useMutation({
    mutationFn: async (data: { name: string; code?: string; branchId?: string }) => {
      const res = await api.post('/inventory/warehouses', data);
      return res.data as { id?: string };
    },
    onSuccess: (created) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['warehouses', tenantId] }),
        queryClient.invalidateQueries({ queryKey: ['branches', tenantId] }),
        queryClient.invalidateQueries({
          queryKey: ['warehouses', tenantId, 'summary', created?.id],
        }),
        queryClient.invalidateQueries({ queryKey: ['stock-balances', tenantId] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      ]),
  });
}
