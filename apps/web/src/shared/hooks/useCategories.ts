import { useQuery } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

export interface Category {
  id: string;
  name: string;
  parentId?: string | null;
  imageFileId?: string | null;
  imageUrl?: string | null;
  productCount?: number;
}

export interface CategoryDetail extends Category {
  productCount: number;
  parent: Category | null;
  children: Array<Category & { productCount: number }>;
}

export function useCategories() {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<Category[]>({
    queryKey: ['categories', tenantId],
    queryFn: async () => {
      const res = await api.get('/inventory/categories');
      return res.data;
    },
    ...refQueryOptions(),
  });
}

export function useCategory(id?: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<CategoryDetail>({
    queryKey: ['categories', tenantId, id],
    queryFn: async () => {
      const res = await api.get(`/inventory/categories/${id}`);
      return res.data;
    },
    enabled: !!id,
    ...refQueryOptions(),
  });
}
