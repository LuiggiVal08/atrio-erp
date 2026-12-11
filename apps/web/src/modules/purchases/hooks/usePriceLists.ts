import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue } from 'react';

import { listQueryOptions, refQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import type { InventoryProduct } from '@/modules/inventory/store/inventory-store';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import api from '@/shared/lib/api/client';

export interface PriceList {
  id: string;
  tenantId: string;
  name: string;
  type?: string;
  revisionId: string;
  revisionNumber: number;
  itemCount?: number;
  currency: string;
  vendorId: string;
  vendorName?: string;
  validFrom?: string | null;
  validTo?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  items?: PriceListItem[];
}

export interface PriceListItem {
  id: string;
  priceListId: string;
  revisionId: string;
  productId: string;
  unitPrice: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity?: number | null;
  baseUnitCost: number;
  createdAt: string;
}

export interface PriceListRevision {
  id?: string;
  revisionId?: string;
  revisionNumber: number;
  createdAt: string;
  currency: string;
  isActive: boolean;
  itemCount?: number;
}

export interface PriceListItemInput {
  productId?: string;
  unitPrice: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity?: number | null;
}

export interface ResolvedSupplierPrice {
  productId: string;
  unitPrice: number;
  baseUnitCost?: number;
  purchaseUnit?: string;
  conversionFactor?: number;
  minQuantity?: number | null;
  revisionId?: string;
  priceListId: string;
}

export interface CreatePriceListInput {
  name: string;
  vendorId: string;
  currency?: string;
  validFrom?: string;
  validTo?: string;
  isActive?: boolean;
}

export interface UpdatePriceListInput {
  name?: string;
  vendorId?: string;
  currency?: string;
  validFrom?: string | null;
  validTo?: string | null;
  isActive?: boolean;
}

interface PriceListFilters {
  vendorId?: string;
  activeOnly?: boolean;
  withItems?: boolean;
}

function listKey(tenantId: string | null, filters?: PriceListFilters) {
  return [
    'price-lists',
    tenantId,
    filters?.vendorId ?? null,
    filters?.activeOnly ?? false,
    filters?.withItems ?? false,
  ];
}

export function usePriceLists(filters?: PriceListFilters) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<PriceList[]>({
    queryKey: listKey(tenantId, filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters?.vendorId) params.set('vendorId', filters.vendorId);
      if (filters?.activeOnly) params.set('activeOnly', 'true');
      if (filters?.withItems) params.set('withItems', 'true');
      const res = await api.get(`/purchasing/price-lists?${params.toString()}`);
      return res.data?.data || res.data?.items || res.data || [];
    },
    enabled: !!tenantId,
    ...refQueryOptions(),
  });
}

export function usePriceList(id: string | undefined) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<PriceList>({
    queryKey: ['price-lists', tenantId, id],
    enabled: !!id && !!tenantId,
    queryFn: async () => {
      const res = await api.get(`/purchasing/price-lists/${id!}`);
      return res.data?.data || res.data;
    },
    ...refQueryOptions(),
  });
}

export function useActivePriceList(vendorId: string | undefined, currency?: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<PriceList | null>({
    queryKey: ['active-price-list', tenantId, vendorId ?? null, currency ?? null],
    enabled: !!vendorId && !!tenantId,
    queryFn: async () => {
      const params = new URLSearchParams({ vendorId: vendorId! });
      if (currency) params.set('currency', currency);
      const res = await api.get(`/purchasing/price-lists/active?${params.toString()}`);
      return res.data?.data ?? res.data ?? null;
    },
    ...refQueryOptions(),
  });
}

export function useResolveSupplierPrices(
  vendorId: string | undefined,
  productIds: string[],
  currency?: string,
) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const productKey = [...productIds].sort().join(',');
  return useQuery<ResolvedSupplierPrice[]>({
    queryKey: [
      'supplier-prices-resolved',
      tenantId,
      vendorId ?? null,
      productKey,
      currency ?? null,
    ],
    enabled: !!vendorId && productIds.length > 0 && !!tenantId,
    queryFn: async () => {
      const params = new URLSearchParams({ vendorId: vendorId!, productIds: productKey });
      if (currency) params.set('currency', currency);
      const res = await api.get(`/purchasing/price-lists/resolve?${params.toString()}`);
      return res.data?.data || res.data || [];
    },
    ...refQueryOptions(),
  });
}

function useInvalidatePriceLists() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['price-lists'] }),
      queryClient.invalidateQueries({ queryKey: ['price-list-items'] }),
      queryClient.invalidateQueries({ queryKey: ['price-list-revisions'] }),
      queryClient.invalidateQueries({ queryKey: ['active-price-list'] }),
      queryClient.invalidateQueries({ queryKey: ['supplier-prices-resolved'] }),
    ]);
}

export function useCreatePriceList() {
  const invalidate = useInvalidatePriceLists();
  const baseCurrency = useBaseCurrency();
  return useMutation({
    mutationFn: async (input: CreatePriceListInput) => {
      const res = await api.post('/purchasing/price-lists', {
        ...input,
        currency: input.currency ?? baseCurrency,
      });
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useUpdatePriceList() {
  const invalidate = useInvalidatePriceLists();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: string } & UpdatePriceListInput) => {
      const res = await api.patch(`/purchasing/price-lists/${id}`, data);
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useDeletePriceList() {
  const invalidate = useInvalidatePriceLists();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/purchasing/price-lists/${id}`);
    },
    onSuccess: invalidate,
  });
}

export function usePriceListItems(priceListId: string | undefined) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<PriceListItem[]>({
    queryKey: ['price-list-items', tenantId, priceListId],
    enabled: !!priceListId && !!tenantId,
    queryFn: async () => {
      const res = await api.get(`/purchasing/price-lists/${priceListId}/items`);
      return res.data?.data || res.data?.items || res.data || [];
    },
    ...refQueryOptions(),
  });
}

export function usePriceListRevisions(priceListId: string | undefined) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const query = useQuery<PriceListRevision[]>({
    queryKey: ['price-list-revisions', tenantId, priceListId],
    enabled: !!priceListId && !!tenantId,
    queryFn: async () => {
      const res = await api.get(`/purchasing/price-lists/${priceListId}/revisions`);
      return res.data?.data || res.data?.items || res.data || [];
    },
    ...refQueryOptions(listQueryOptions()),
  });
  return { ...query, revisions: query.data ?? [] };
}

export function usePriceListCatalogProducts(search: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const deferredSearch = useDeferredValue(search.trim());
  const query = useQuery<{ items: InventoryProduct[]; total: number }>({
    queryKey: ['price-list-catalog-products', tenantId, deferredSearch],
    enabled: !!tenantId,
    queryFn: async () => {
      const params = new URLSearchParams({
        search: deferredSearch,
        pageSize: '50',
        isActive: 'true',
      });
      const res = await api.get(`/inventory/products?${params.toString()}`);
      const items = res.data?.items ?? res.data?.data ?? res.data ?? [];
      return {
        items,
        total: res.data?.total ?? res.data?.totalItems ?? items.length,
      };
    },
    ...refQueryOptions(listQueryOptions()),
  });
  return {
    ...query,
    products: query.data?.items ?? [],
    total: query.data?.total ?? 0,
  };
}

export function useAddPriceListItem() {
  const invalidate = useInvalidatePriceLists();
  return useMutation({
    mutationFn: async ({ priceListId, ...data }: PriceListItemInput & { priceListId: string }) => {
      const res = await api.post(`/purchasing/price-lists/${priceListId}/items`, data);
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useUpdatePriceListItem() {
  const invalidate = useInvalidatePriceLists();
  return useMutation({
    mutationFn: async ({
      priceListId,
      itemId,
      ...data
    }: PriceListItemInput & { priceListId: string; itemId: string }) => {
      const res = await api.patch(`/purchasing/price-lists/${priceListId}/items/${itemId}`, data);
      return res.data;
    },
    onSuccess: invalidate,
  });
}

export function useRemovePriceListItem() {
  const invalidate = useInvalidatePriceLists();
  return useMutation({
    mutationFn: async ({ priceListId, itemId }: { priceListId: string; itemId: string }) => {
      await api.delete(`/purchasing/price-lists/${priceListId}/items/${itemId}`);
    },
    onSuccess: invalidate,
  });
}
