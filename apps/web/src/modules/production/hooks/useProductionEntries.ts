import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface ProductionEntryLine {
  id: string;
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface ProductionEntry {
  id: string;
  tenantId: string;
  warehouseId: string;
  kind: 'CONSUMPTION' | 'OUTPUT';
  status: 'DRAFT' | 'POSTED' | 'CANCELLED';
  notes: string | null;
  operationKey: string | null;
  postedAt: string | null;
  createdAt: string;
  lines: ProductionEntryLine[];
}

export interface CreateProductionEntryInput {
  warehouseId: string;
  kind: 'CONSUMPTION' | 'OUTPUT';
  operationKey?: string;
  notes?: string;
  lines: Array<{ productId: string; quantity: number; unitCost?: number }>;
}

export function useProductionEntries() {
  return useQuery<ProductionEntry[]>({
    queryKey: ['production-entries'],
    queryFn: async () => (await api.get('/inventory/production-entries')).data,
    ...listQueryOptions(txQueryOptions()),
  });
}

function invalidateProductionData(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all(
    ['production-entries', 'stock-balances', 'stock-movements', 'inventory', 'product'].map((key) =>
      queryClient.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

export function useCreateProductionEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateProductionEntryInput) =>
      (await api.post('/inventory/production-entries', input)).data,
    onSuccess: () => invalidateProductionData(queryClient),
  });
}

export function usePostProductionEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post(`/inventory/production-entries/${id}/post`)).data,
    onSuccess: () => invalidateProductionData(queryClient),
  });
}

export function useCancelProductionEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post(`/inventory/production-entries/${id}/cancel`)).data,
    onSuccess: () => invalidateProductionData(queryClient),
  });
}
