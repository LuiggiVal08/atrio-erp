import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface CashDenomination {
  id: string;
  currency: string;
  denomValue: number;
  isActive: boolean;
}

export interface AvailableCashDenomination extends CashDenomination {
  available: number | null;
}

export interface CashDenominationCount {
  id: string;
  currency: string;
  denomValue: number;
  quantity: number;
  subtotal: number;
  countType: 'OPENING' | 'CLOSING';
}

export interface CashSessionSummary {
  id: string;
  status: 'OPEN' | 'CLOSED' | string;
  cashRegisterId: string;
  register: { id: string; name: string; code?: string; branch?: { name: string } };
  userId: string;
  user: { id: string; name: string; email: string } | null;
  openedAt: string;
  closedAt: string | null;
  openingBalance: number;
  openingByCurrency: Record<string, number>;
  movementsNetByCurrency: Record<string, number>;
  blindClose: boolean;
  countsSubmittedAt: string | null;
  hasDiscrepancy: boolean;
  requiresApproval: boolean;
  justificationNote: string | null;
  closingNote: string | null;
  counts: CashDenominationCount[];
  cashByCurrency: {
    expected: Record<string, number>;
    counted: Record<string, number>;
    difference: Record<string, number>;
  };
  digital: Array<{
    id: string;
    documentType: string;
    documentId: string;
    method: string;
    destinationType: string;
    destinationId?: string | null;
    destinationName: string;
    currency: string;
    received: number;
    paid: number;
    paymentReference: string | null;
    createdAt: string;
  }>;
}

export function useCashSessionSummary(sessionId: string | undefined) {
  return useQuery<CashSessionSummary>({
    queryKey: ['cash-session', sessionId],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/sessions/${sessionId}`);
      return res.data?.data || res.data;
    },
    enabled: !!sessionId,
    refetchInterval: 30_000,
  });
}

export function useCashDenominations(currency?: string, includeInactive = false) {
  return useQuery<CashDenomination[]>({
    queryKey: ['cash-denominations', currency ?? 'all', includeInactive],
    queryFn: async () => {
      const res = await api.get('/cash-payments/denominations', {
        params: {
          ...(currency ? { currency } : {}),
          ...(includeInactive ? { includeInactive: true } : {}),
        },
      });
      return res.data?.data || res.data || [];
    },
  });
}

export function useAvailableCashDenominations(sessionId: string | undefined) {
  return useQuery<AvailableCashDenomination[]>({
    queryKey: ['cash-denominations', 'available', sessionId],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/sessions/${sessionId}/available-denominations`);
      return res.data?.data || res.data || [];
    },
    enabled: !!sessionId,
    staleTime: 30_000,
  });
}

export function useUpsertCashDenomination() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { currency: string; denomination: number; isActive?: boolean }) => {
      const res = await api.post('/cash-payments/denominations', data);
      return res.data?.data || res.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cash-denominations'] }),
  });
}

export function useOpenCashSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      cashRegisterId: string;
      openingBalance: number;
      openingBalances?: Array<{ currency: string; amount: number }>;
      openingDenominations?: Record<string, Record<string, number>>;
      blindClose?: boolean;
    }) => {
      const res = await api.post('/cash-payments/sessions', data);
      return res.data?.data || res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
      void queryClient.invalidateQueries({ queryKey: ['cash-register-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-sessions'] });
    },
  });
}

export function useSubmitCashCounts(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      countType: 'OPENING' | 'CLOSING';
      counts: Array<{ currency: string; denomination: number; quantity: number }>;
    }) => {
      const res = await api.post(`/cash-payments/sessions/${sessionId}/counts`, data);
      return res.data?.data || res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-session', sessionId] });
      void queryClient.invalidateQueries({ queryKey: ['cash-register-detail'] });
    },
  });
}

export function useManualCashMovement(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      movementType: string;
      amount: number;
      currency: string;
      reason: string;
      reference?: string;
      denominations?: Record<string, number>;
    }) => {
      const res = await api.post(`/cash-payments/sessions/${sessionId}/movements`, data);
      return res.data?.data || res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-session', sessionId] });
      void queryClient.invalidateQueries({ queryKey: ['cash-register-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
    },
  });
}

export function useCloseCashSession(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      justificationNote?: string;
      countedBalances?: Record<string, number>;
    }) => {
      const res = await api.post(`/cash-payments/sessions/${sessionId}/close`, data);
      return res.data?.data || res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-session', sessionId] });
      void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
      void queryClient.invalidateQueries({ queryKey: ['cash-register-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['pos-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['cash-session-reports', sessionId] });
    },
  });
}

export interface CashReportSnapshot {
  type: 'X' | 'Z';
  number: string | null;
  sequence: number | null;
  sessionId: string;
  cashRegisterId: string;
  register: { id: string; name?: string; code?: string };
  user: { id: string; name: string; email: string } | null;
  openedAt: string;
  closedAt: string | null;
  generatedAt: string;
  blindClose: boolean;
  expectedRevealed: boolean;
  openingByCurrency: Record<string, number>;
  movementsNetByCurrency: Record<string, number>;
  expectedByCurrency: Record<string, number>;
  countedByCurrency: Record<string, number>;
  differenceByCurrency: Record<string, number>;
  tolerance: number;
  baseCurrency: string;
  rates: Record<string, number>;
  expectedBase: number;
  countedBase: number;
  differenceBase: number;
  hasDiscrepancy: boolean;
  requiresApproval: boolean;
  justificationNote: string | null;
  closingNote: string | null;
  closingDenominations: Record<string, Record<string, number>>;
  counts: Array<{
    currency: string;
    denomValue: number;
    quantity: number;
    subtotal: number;
    countType: string;
  }>;
  digital: Array<{
    id: string;
    method: string;
    destinationType: string;
    destinationName: string;
    currency: string;
    received: number;
    paid: number;
    paymentReference: string | null;
    createdAt: string;
  }>;
}

export interface CashSessionReport {
  id: string;
  tenantId: string;
  sessionId: string;
  cashRegisterId: string;
  type: 'X' | 'Z';
  number: string | null;
  sequence: number | null;
  baseCurrency: string;
  expectedBase: number;
  countedBase: number;
  differenceBase: number;
  hasDiscrepancy: boolean;
  requiresApproval: boolean;
  createdAt: string;
  snapshot: CashReportSnapshot;
}

export function useCashSessionReports(sessionId: string | undefined) {
  return useQuery<CashSessionReport[]>({
    queryKey: ['cash-session-reports', sessionId],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/sessions/${sessionId}/reports`);
      return res.data?.data || res.data || [];
    },
    enabled: !!sessionId,
  });
}

export function useCashReport(reportId: string | undefined) {
  return useQuery<CashSessionReport>({
    queryKey: ['cash-report', reportId],
    queryFn: async () => {
      const res = await api.get(`/cash-payments/reports/${reportId}`);
      return res.data?.data || res.data;
    },
    enabled: !!reportId,
  });
}

export function useGenerateXReport(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await api.post(`/cash-payments/sessions/${sessionId}/reports/x`);
      return (res.data?.data || res.data) as CashSessionReport;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cash-session-reports', sessionId] });
    },
  });
}

export function useExportCashReport() {
  return useMutation({
    mutationFn: async (reportId: string) => {
      const res = await api.get(`/cash-payments/reports/${reportId}/export`);
      const payload = res.data?.data || res.data;
      return payload as { filename: string; content: string };
    },
    onSuccess: (payload) => {
      const blob = new Blob([payload.content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = payload.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    },
  });
}
