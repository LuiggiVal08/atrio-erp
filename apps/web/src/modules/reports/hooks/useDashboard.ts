import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

import type { KpiId } from '../lib/dashboard-kpis';

interface DashboardSummary {
  todaySales: number;
  monthSales: number;
  monthSalesPrev: number;
  salesChange: number;
  activeClients: number;
  lowStockProducts: number;
  todayCashMovements: number;
  pendingOrders: number;
  ticketAverage: number;
  todayOrderCount: number;
  outOfStockProducts: number;
}

interface SalesTrend {
  date: string;
  total: number;
}

interface TopProduct {
  product: string;
  quantity: number;
  total: number;
}

interface LowStockItem {
  product: string;
  sku: string;
  warehouse: string;
  quantity: number;
}

export interface HotProduct {
  productId: string;
  product: string;
  sku: string;
  soldLast30Days: number;
  currentStock: number;
  dailyVelocity: number;
  daysOfStock: number | null;
  belowMinStock: boolean;
}

export interface FinancialSummary {
  period: { from: string; to: string };
  income: number;
  expenses: number;
  balance: number;
  breakdown: {
    salesIncome: number;
    purchaseExpenses: number;
    pettyCashExpenses: number;
  };
}

interface Widget {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  config: Record<string, any>;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardKpiPreference {
  kpis: KpiId[] | null;
}

export function useDashboardSummary() {
  return useQuery<DashboardSummary>({
    queryKey: ['reports', 'dashboard', 'summary'],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/summary');
      return res.data;
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useSalesTrend(dateFrom: string, dateTo: string) {
  return useQuery<SalesTrend[]>({
    queryKey: ['reports', 'dashboard', 'sales-trend', dateFrom, dateTo],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/sales-trend', {
        params: { dateFrom, dateTo },
      });
      return res.data;
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useTopProducts(limit = 10, order: 'asc' | 'desc' = 'desc') {
  return useQuery<TopProduct[]>({
    queryKey: ['reports', 'dashboard', 'top-products', limit, order],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/top-products', {
        params: { limit, order },
      });
      return res.data;
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useHotProducts(limit = 8) {
  return useQuery<HotProduct[]>({
    queryKey: ['reports', 'dashboard', 'hot-products', limit],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/hot-products', {
        params: { limit },
      });
      return res.data;
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useFinancialSummary(dateFrom: string, dateTo: string, enabled = true) {
  return useQuery<FinancialSummary>({
    queryKey: ['reports', 'dashboard', 'financial-summary', dateFrom, dateTo],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/financial-summary', {
        params: { dateFrom, dateTo },
      });
      return res.data;
    },
    enabled,
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useLowStock() {
  return useQuery<LowStockItem[]>({
    queryKey: ['reports', 'dashboard', 'low-stock'],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/low-stock');
      return res.data;
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function useWidgets() {
  return useQuery<Widget[]>({
    queryKey: ['reports', 'widgets'],
    queryFn: async () => {
      const res = await api.get('/reports/widgets');
      return res.data;
    },
  });
}

export function useDashboardKpiPreference(enabled = true, scopeKey = 'default') {
  return useQuery<DashboardKpiPreference>({
    queryKey: ['reports', 'dashboard', 'kpis', scopeKey],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard/kpis');
      return res.data;
    },
    enabled,
    ...txQueryOptions(),
  });
}

export function useSaveDashboardKpis(scopeKey = 'default') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (kpis: KpiId[]) => {
      const res = await api.put<DashboardKpiPreference>('/reports/dashboard/kpis', { kpis });
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['reports', 'dashboard', 'kpis', scopeKey], data);
    },
  });
}
