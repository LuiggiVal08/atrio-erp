import { useQuery } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface Wallet {
  id: string;
  name: string;
  provider: string;
  reference?: string | null;
  currency: string;
  balance: number;
  isActive: boolean;
}

export function useWallets(options?: { includeInactive?: boolean }) {
  const includeInactive = options?.includeInactive ?? false;
  return useQuery<Wallet[]>({
    queryKey: ['wallets', { includeInactive }],
    queryFn: async () => {
      const res = await api.get('/cash-payments/wallets', {
        params: includeInactive ? { includeInactive: true } : undefined,
      });
      return res.data?.data || res.data?.items || res.data || [];
    },
  });
}
