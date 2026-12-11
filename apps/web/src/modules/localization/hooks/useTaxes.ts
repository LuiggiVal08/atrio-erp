import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { refQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

export const TAX_TYPES = [
  'VAT',
  'TRANSACTION_TAX',
  'CONSUMPTION_TAX',
  'RETENTION',
  'OTHER',
] as const;
export type TaxType = (typeof TAX_TYPES)[number];

export interface Tax {
  id: string;
  name: string;
  code?: string | null;
  localCode?: string | null;
  rate: number;
  type: string;
  country: string;
  isActive: boolean;
}

export function useTaxes() {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery({
    queryKey: ['taxes', tenantId],
    ...refQueryOptions(),
    queryFn: async () => {
      const res = await api.get('/localization/taxes');
      return res.data as Tax[];
    },
  });
}

export interface TaxMutationInput {
  name: string;
  rate: number;
  type: TaxType;
  country?: string;
  code?: string | null;
  localCode?: string | null;
  liability?: string;
  calculationBase?: string;
  isActive?: boolean;
}

export function useCreateTax() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: TaxMutationInput) => {
      const res = await api.post('/localization/taxes', data);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['taxes'] }),
  });
}

export function useUpdateTax() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: Partial<TaxMutationInput> & { id: string }) => {
      const res = await api.patch(`/localization/taxes/${id}`, data);
      return res.data as Tax;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['taxes'] });
      void qc.invalidateQueries({ queryKey: ['inventory'] });
      void qc.invalidateQueries({ queryKey: ['payment-methods'] });
    },
  });
}

export function useDeleteTax() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/localization/taxes/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['taxes'] }),
  });
}
