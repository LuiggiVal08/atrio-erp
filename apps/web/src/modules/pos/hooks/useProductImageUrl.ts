import { useQuery } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export function useFirstProductImageUrl(productId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['product-first-image-url', productId],
    queryFn: async () => {
      if (!productId) return null;
      const res = await api.get(`/inventory/products/${productId}/first-image-url`);
      return res.data?.url ?? null;
    },
    enabled: enabled && !!productId,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}
