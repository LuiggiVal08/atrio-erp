import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { txQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

export const PRODUCT_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif';
export function isSupportedProductImage(file: File) {
  return /\.(jpe?g|png|webp|gif)$/i.test(file.name) && file.size <= 5 * 1024 * 1024;
}

export interface ProductImage {
  id: string;
  url: string;
  originalName: string;
}

function invalidateProductQueries(queryClient: QueryClient, id: string, tenantId: string | null) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['product-images', id, tenantId] }),
    queryClient.invalidateQueries({ queryKey: ['product', id, tenantId] }),
    queryClient.invalidateQueries({ queryKey: ['inventory', 'products', 'all'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory', 'list'] }),
  ]);
}

export function useProductImages(id: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery({
    queryKey: ['product-images', id, tenantId],
    ...txQueryOptions(),
    queryFn: async () => {
      const res = await api.get(`/inventory/products/${id}/images`);
      return res.data as ProductImage[];
    },
    enabled: !!id,
  });
}

export function useUploadProductImage() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useMutation({
    mutationFn: async ({ id, file }: { id: string; file: File }) => {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post(`/inventory/products/${id}/image`, formData);
      return res.data as { imageUrl: string };
    },
    onSuccess: (_, { id }) => invalidateProductQueries(queryClient, id, tenantId),
  });
}

export function useUploadProductImages() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useMutation({
    mutationFn: async ({ id, files }: { id: string; files: File[] }) => {
      const formData = new FormData();
      files.forEach((file) => formData.append('images', file));
      const res = await api.post(`/inventory/products/${id}/images`, formData);
      return res.data as ProductImage[];
    },
    onSuccess: (_, { id }) => invalidateProductQueries(queryClient, id, tenantId),
  });
}

export function useDeleteProductImage() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/inventory/products/${id}/image`);
    },
    onSuccess: (_, id) => invalidateProductQueries(queryClient, id, tenantId),
  });
}

export function useDeleteProductImageById() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useMutation({
    mutationFn: async ({ id, fileId }: { id: string; fileId: string }) => {
      await api.delete(`/inventory/products/${id}/images/${fileId}`);
    },
    onSuccess: (_, { id }) => invalidateProductQueries(queryClient, id, tenantId),
  });
}
