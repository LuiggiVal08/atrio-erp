import { useQuery } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface BankAccount {
  id: string;
  name: string;
  bankName: string;
  accountNumber: string;
  accountType: string;
  currency: string;
  balance: number;
  isActive: boolean;
}

export function useBankAccounts(options?: { includeInactive?: boolean }) {
  const includeInactive = options?.includeInactive ?? false;
  return useQuery<BankAccount[]>({
    queryKey: ['bank-accounts', { includeInactive }],
    queryFn: async () => {
      const res = await api.get('/cash-payments/bank-accounts', {
        params: includeInactive ? { includeInactive: true } : undefined,
      });
      return res.data?.data || res.data?.items || res.data || [];
    },
  });
}
