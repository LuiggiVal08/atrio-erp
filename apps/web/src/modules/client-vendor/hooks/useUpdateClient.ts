import { useMutation, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface UpdateClientInput {
  legalName?: string;
  documentId?: string;
  identificationType?: string;
  taxId?: string;
  email?: string | null;
  phone?: string | null;
  contributorType?: string;
  address?: {
    country: string;
    state: string;
    city: string;
    stateCode?: string;
    cityId?: string;
    addressLine: string;
    reference?: string;
    postalCode?: string;
    latitude?: number;
    longitude?: number;
  } | null;
}

export function useUpdateClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: UpdateClientInput & { id: string }) => {
      const res = await api.patch(`/client-vendor/clients/${id}`, data);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['fichaTercero', 'client', variables.id] });
    },
  });
}
