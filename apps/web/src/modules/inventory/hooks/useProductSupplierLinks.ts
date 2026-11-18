import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/shared/lib/api/client';
import { useTenantStore } from '@/core/tenant/store';
import { txQueryOptions } from '@/core/lib/query-defaults';

export interface ProductSupplierLink {
  id: string;
  productId: string;
  supplierId: string;
  supplierSku: string | null;
  unitCost: number | null;
  lastCost: number | null;
  leadTimeDays: number | null;
  isPrimary: boolean;
  isActive: boolean;
  priority: number;
  supplierName?: string;
}

export interface ProductSupplierPayload {
  supplierId: string;
  supplierSku?: string | null;
  unitCost?: number | null;
  lastCost?: number | null;
  leadTimeDays?: number | null;
  isPrimary?: boolean;
  isActive?: boolean;
  priority?: number;
}

const rootKey = (productId: string) => ['product-suppliers', productId];

export function useProductSupplierLinks(productId: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<ProductSupplierLink[]>({
    queryKey: [...rootKey(productId), tenantId],
    queryFn: async () => (await api.get(`/inventory/products/${productId}/suppliers`)).data,
    enabled: !!productId,
    ...txQueryOptions(),
  });
}

function useInvalidateProductSuppliers() {
  const queryClient = useQueryClient();
  return (productId: string) => Promise.all([
    queryClient.invalidateQueries({ queryKey: rootKey(productId) }),
    queryClient.invalidateQueries({ queryKey: ['product', productId] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    queryClient.invalidateQueries({ queryKey: ['catalog-suppliers'] }),
  ]);
}

export function useCreateProductSupplierLink() {
  const invalidate = useInvalidateProductSuppliers();
  return useMutation({
    mutationFn: async ({ productId, ...data }: ProductSupplierPayload & { productId: string }) =>
      (await api.post(`/inventory/products/${productId}/suppliers`, data)).data as ProductSupplierLink,
    onSuccess: (_data, variables) => invalidate(variables.productId),
  });
}

export function useUpdateProductSupplierLink() {
  const invalidate = useInvalidateProductSuppliers();
  return useMutation({
    mutationFn: async ({ productId, supplierId, ...data }: ProductSupplierPayload & { productId: string; supplierId: string }) =>
      (await api.patch(`/inventory/products/${productId}/suppliers/${supplierId}`, data)).data as ProductSupplierLink,
    onSuccess: (_data, variables) => invalidate(variables.productId),
  });
}

export function useSetPrimaryProductSupplierLink() {
  const invalidate = useInvalidateProductSuppliers();
  return useMutation({
    mutationFn: async ({ productId, supplierId }: { productId: string; supplierId: string }) =>
      (await api.patch(`/inventory/products/${productId}/suppliers/${supplierId}/primary`)).data as ProductSupplierLink[],
    onSuccess: (_data, variables) => invalidate(variables.productId),
  });
}

export function useDeleteProductSupplierLink() {
  const invalidate = useInvalidateProductSuppliers();
  return useMutation({
    mutationFn: async ({ productId, supplierId }: { productId: string; supplierId: string }) => {
      await api.delete(`/inventory/products/${productId}/suppliers/${supplierId}`);
    },
    onSuccess: (_data, variables) => invalidate(variables.productId),
  });
}
