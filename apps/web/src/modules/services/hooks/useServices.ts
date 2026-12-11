import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listQueryOptions, refQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface ServiceItem {
  id: string;
  name: string;
  currency: string;
  periodicity: string | null;
  defaultAmount: number;
  isActive: boolean;
  branchId: string | null;
  branchName: string | null;
  partnerId: string | null;
}

export interface ServiceBill {
  id: string;
  serviceId: string;
  serviceName: string;
  period: string;
  amount: number;
  paidAmount: number;
  balance: number;
  igtfAmount: number;
  currency: string;
  status: 'PENDING' | 'PAID';
  effectiveStatus: 'PENDING' | 'OVERDUE' | 'PAID';
  dueDate: string | null;
  branchId: string | null;
  branchName: string | null;
  partnerId: string | null;
  paidAt: string | null;
}

export interface ServicePaymentLine {
  id: string;
  method: string;
  destinationType: string;
  currency: string;
  amount: number;
  appliedDocumentAmount: number;
  igtfAmount: number | null;
  paymentReference: string | null;
  createdAt: string;
}

export function useServices() {
  return useQuery<ServiceItem[]>({
    queryKey: ['services'],
    queryFn: async () => {
      const res = await api.get('/services');
      return res.data as ServiceItem[];
    },
    ...refQueryOptions(),
  });
}

export function useServiceBills(filters: { status?: string; serviceId?: string } = {}) {
  return useQuery<ServiceBill[]>({
    queryKey: ['service-bills', filters.status ?? '', filters.serviceId ?? ''],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.status) params.set('status', filters.status);
      if (filters.serviceId) params.set('serviceId', filters.serviceId);
      const qs = params.toString();
      const res = await api.get(`/services/bills${qs ? `?${qs}` : ''}`);
      return res.data as ServiceBill[];
    },
    ...txQueryOptions(listQueryOptions()),
  });
}

export function useBillPayments(billId: string | null) {
  return useQuery<ServicePaymentLine[]>({
    queryKey: ['service-bill-payments', billId],
    enabled: Boolean(billId),
    queryFn: async () => {
      const res = await api.get(`/services/bills/${billId}/payments`);
      return res.data as ServicePaymentLine[];
    },
    ...txQueryOptions(),
  });
}

export function useCreateService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      name: string;
      currency: string;
      periodicity?: string;
      defaultAmount?: number;
      branchId?: string;
      partnerId?: string;
    }) => (await api.post('/services', data)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['services'] }),
  });
}

export function useCreateBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      serviceId: string;
      period: string;
      amount: number;
      currency: string;
      dueDate?: string;
      branchId?: string;
      partnerId?: string;
      notes?: string;
    }) => (await api.post('/services/bills', data)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['service-bills'] }),
  });
}

export function usePayBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ billId, data }: { billId: string; data: Record<string, unknown> }) =>
      (await api.post(`/services/bills/${billId}/pay`, data)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['service-bills'] });
      qc.invalidateQueries({ queryKey: ['service-bill-payments'] });
      qc.invalidateQueries({ queryKey: ['cash-registers'] });
      qc.invalidateQueries({ queryKey: ['bank-accounts'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
  });
}

export function useQuickServicePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) =>
      (await api.post('/services/quick-pay', data)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['services'] });
      qc.invalidateQueries({ queryKey: ['service-bills'] });
      qc.invalidateQueries({ queryKey: ['service-bill-payments'] });
      qc.invalidateQueries({ queryKey: ['cash-registers'] });
      qc.invalidateQueries({ queryKey: ['bank-accounts'] });
      qc.invalidateQueries({ queryKey: ['wallets'] });
    },
  });
}
