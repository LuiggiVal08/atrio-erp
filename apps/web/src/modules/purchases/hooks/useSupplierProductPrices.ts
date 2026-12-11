import { useQuery } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

export interface SupplierProductPriceRecord {
  id: string;
  supplierId: string;
  productId: string;
  currency: string;
  unitCost: number | string;
  minQuantity: number | string | null;
  validFrom: string;
  validTo: string | null;
  source: string;
  isActive: boolean;
  createdAt: string;
}

export function useSupplierProductPrices(productId: string | undefined) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<SupplierProductPriceRecord[]>({
    queryKey: ['supplier-product-prices', tenantId, productId ?? null],
    enabled: !!productId && !!tenantId,
    queryFn: async () => {
      const res = await api.get(`/purchasing/supplier-product-prices/product/${productId}`);
      return res.data?.data || res.data || [];
    },
    ...refQueryOptions(),
  });
}

export function useSuggestedSupplierPrice(productId: string | undefined, supplierId?: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<{ unitCost: number }>({
    queryKey: [
      'supplier-product-price-suggestion',
      tenantId,
      productId ?? null,
      supplierId ?? null,
    ],
    enabled: !!productId && !!tenantId,
    queryFn: async () => {
      const params = supplierId ? `?supplierId=${encodeURIComponent(supplierId)}` : '';
      const res = await api.get(
        `/purchasing/supplier-product-prices/product/${productId}/suggestion${params}`,
      );
      return res.data?.data ?? res.data;
    },
    ...refQueryOptions(),
  });
}
