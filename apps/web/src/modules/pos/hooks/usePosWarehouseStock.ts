import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useDefaultWarehouse, useWarehouses } from '@/modules/inventory/hooks/useWarehouses';
import api from '@/shared/lib/api/client';

import { usePosStore } from '../store/pos-store';

export interface WarehouseStockBalance {
  productId: string;
  warehouseId: string;
  quantity: number;
  warehouse: { id: string; name: string; code: string | null; branchId: string | null };
}

export interface StockReservation {
  id: string;
  tenantId: string;
  productId: string;
  warehouseId: string;
  posSessionId: string | null;
  quantity: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export function usePosDefaultWarehouse() {
  return useDefaultWarehouse();
}

export function usePosBranchWarehouse() {
  const cashRegisterId = usePosStore((state) => state.session?.cashRegisterId);
  const { data: cashRegisters = [] } = useCashRegisters();
  const cashRegister = cashRegisters.find((r) => r.id === cashRegisterId);
  const branchId = cashRegister?.branchId;

  const { data: warehouses = [] } = useWarehouses();

  // Return the first warehouse for this branch, or the default warehouse as fallback
  const branchWarehouse = branchId
    ? warehouses.find((w) => w.branchId === branchId && w.isActive)
    : null;

  return branchWarehouse ?? null;
}

export function usePosWarehouseStockBalances(warehouseId: string | undefined) {
  const tenantId = useTenantStore(
    (state: { activeTenantId: string | null }) => state.activeTenantId,
  );
  return useQuery<WarehouseStockBalance[]>({
    queryKey: ['pos-warehouse-stock', tenantId, warehouseId],
    queryFn: async ({ signal }) => {
      if (!warehouseId) return [];
      const res = await api.get('/inventory/stock', { signal });
      const allBalances = res.data as WarehouseStockBalance[];
      return allBalances.filter((b) => b.warehouseId === warehouseId);
    },
    enabled: !!tenantId && !!warehouseId,
    ...refQueryOptions(),
  });
}

export function usePosProductWarehouseStock(
  productId: string | undefined,
  warehouseId: string | undefined,
) {
  const { data: balances = [] } = usePosWarehouseStockBalances(warehouseId);
  return balances.find((b) => b.productId === productId)?.quantity ?? 0;
}

export function usePosProductAvailableStock(
  productId: string | undefined,
  warehouseId: string | undefined,
) {
  const tenantId = useTenantStore(
    (state: { activeTenantId: string | null }) => state.activeTenantId,
  );
  return useQuery<number>({
    queryKey: ['pos-available-stock', tenantId, productId, warehouseId],
    queryFn: async ({ signal }) => {
      if (!productId || !warehouseId) return 0;
      const res = await api.get(`/inventory/stock/${productId}/${warehouseId}/available`, {
        signal,
      });
      return res.data?.availableQuantity ?? 0;
    },
    enabled: !!tenantId && !!productId && !!warehouseId,
    ...txQueryOptions(),
  });
}

export function useReserveStock() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore(
    (state: { activeTenantId: string | null }) => state.activeTenantId,
  );
  return useMutation({
    mutationKey: ['reserve-stock', tenantId],
    mutationFn: async (data: {
      productId: string;
      warehouseId: string;
      posSessionId: string | null;
      quantity: number;
      ttlMinutes?: number;
    }) => {
      const res = await api.post(`/inventory/stock/${data.productId}/${data.warehouseId}/reserve`, {
        posSessionId: data.posSessionId,
        quantity: data.quantity,
        ttlMinutes: data.ttlMinutes,
      });
      return res.data as StockReservation;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pos-available-stock'] });
    },
  });
}

export function useReleaseReservation() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore(
    (state: { activeTenantId: string | null }) => state.activeTenantId,
  );
  return useMutation({
    mutationKey: ['release-reservation', tenantId],
    mutationFn: async (data: { productId: string; warehouseId: string; reservationId: string }) => {
      await api.post(
        `/inventory/stock/${data.productId}/${data.warehouseId}/release/${data.reservationId}`,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pos-available-stock'] });
    },
  });
}

export function useReleaseReservationsBySession() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore(
    (state: { activeTenantId: string | null }) => state.activeTenantId,
  );
  return useMutation({
    mutationKey: ['release-reservations-by-session', tenantId],
    mutationFn: async (posSessionId: string) => {
      await api.post(`/inventory/stock/reservations/release-by-session/${posSessionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pos-available-stock'] });
    },
  });
}
