import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '@/shared/lib/api/client';

export type AccountKind = 'BANK' | 'WALLET';

export interface AccountMovement {
  id: string;
  type: 'in' | 'out';
  amount: number;
  currency: string;
  exchangeRate: number;
  accountAmount: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  documentNumber: string | null;
  paymentReference: string | null;
  reference: string | null;
  paymentMethod: string | null;
  description: string | null;
  createdAt: string;
}

export interface AccountMovementsResponse {
  account: {
    id: string;
    name: string;
    currency: string;
    balance: number;
    isActive: boolean;
  };
  movements: AccountMovement[];
}

export interface AccountMovementFilters {
  reference?: string;
  from?: string;
  to?: string;
}

export function useAccountMovements(
  kind: AccountKind,
  id: string | null,
  filters: AccountMovementFilters = {},
) {
  const basePath = kind === 'BANK' ? 'bank-accounts' : 'wallets';
  const term = filters.reference?.trim() ?? '';
  const from = filters.from ?? '';
  const to = filters.to ?? '';
  return useQuery<AccountMovementsResponse>({
    queryKey: ['cash', 'account-movements', kind, id, term, from, to],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/${basePath}/${id}/movements`, {
        params: {
          ...(term ? { reference: term } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
      });
      return res.data;
    },
    enabled: !!id,
    placeholderData: keepPreviousData,
  });
}
