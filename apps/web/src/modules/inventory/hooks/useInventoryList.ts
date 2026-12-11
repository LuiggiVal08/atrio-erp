import { useQuery } from '@tanstack/react-query';
import { useDeferredValue } from 'react';

import type { DocumentStatus } from '@/core/components/DocumentStateBadge';
import { listQueryOptions } from '@/core/lib/query-defaults';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

import { useInventoryStore, type InventoryProduct } from '../store/inventory-store';

function mapProduct(item: any): InventoryProduct {
  return {
    id: item.id,
    sku: item.sku,
    barcode: item.barcode ?? null,
    name: item.name,
    brandId: item.brandId ?? null,
    brand: item.brand ?? '',
    category: item.category ?? '',
    stock: item.stock ?? 0,
    unitPrice: item.unitPrice ?? 0,
    averageCost: item.costPrice ?? 0,
    taxRate: item.taxRate ?? 0,
    supplierId: item.supplierId ?? null,
    supplierSku: item.supplierSku ?? null,
    supplierUnitCost: item.supplierUnitCost ?? item.costPrice ?? 0,
    supplierLeadTimeDays: item.supplierLeadTimeDays ?? null,
    baseUnit: item.baseUnit ?? undefined,
    purchaseUnit: item.purchaseUnit ?? undefined,
    conversionFactor: item.conversionFactor ?? undefined,
    primarySupplierId: item.primarySupplierId ?? undefined,
    isService: item.isService ?? false,
    inventoryBehavior: item.inventoryBehavior ?? (item.isService ? 'SERVICE' : 'RESALE'),
    inputBehavior: item.inputBehavior ?? 'AMBOS',
    blockOnNoStock: item.blockOnNoStock ?? true,
    minStock: item.minStock ?? 0,
    maxStock: item.maxStock ?? null,
    reorderPoint: item.reorderPoint ?? 0,
    isActive: item.isActive ?? true,
    status: (item.isActive ? 'approved' : 'cancelled') as DocumentStatus,
  };
}

function mapItems(data: any): { items: InventoryProduct[]; total: number } {
  const items = (data.items ?? data.data ?? data ?? []).map(mapProduct);
  const total = data.total ?? data.totalItems ?? items.length;
  return { items, total };
}

export function useInventoryList(options?: { categoryId?: string }) {
  const {
    page,
    pageSize,
    filter,
    categoryFilter,
    brandFilter,
    statusFilter,
    sortColumn,
    sortDirection,
  } = useInventoryStore();
  const deferredFilter = useDeferredValue(filter);
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const supportedSort =
    sortColumn === 'averageCost'
      ? 'costPrice'
      : ['sku', 'name', 'unitPrice'].includes(sortColumn ?? '')
        ? sortColumn
        : null;

  const query = useQuery({
    queryKey: [
      'inventory',
      'list',
      tenantId,
      page,
      pageSize,
      deferredFilter,
      categoryFilter,
      brandFilter,
      statusFilter,
      supportedSort,
      sortDirection,
      options?.categoryId ?? null,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...(deferredFilter && { search: deferredFilter }),
        ...(categoryFilter && { categoryId: categoryFilter }),
        ...(brandFilter && { brandId: brandFilter }),
        ...(statusFilter !== 'all' && { isActive: statusFilter === 'active' ? 'true' : 'false' }),
        ...(supportedSort && { sortBy: supportedSort, sortDir: sortDirection }),
        ...(options?.categoryId ? { categoryId: options.categoryId } : {}),
      });
      const res = await api.get(`/inventory/products?${params}`);
      return mapItems(res.data);
    },
    ...listQueryOptions(),
  });

  return {
    ...query,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
  };
}

export function useInventoryProducts(supplierId?: string) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  return useQuery<InventoryProduct[]>({
    queryKey: ['inventory', 'products', 'all', tenantId, supplierId ?? null],
    ...listQueryOptions(),
    queryFn: async () => {
      const params = new URLSearchParams({ pageSize: '1000' });
      if (supplierId) params.set('supplierId', supplierId);
      const res = await api.get(`/inventory/products?${params.toString()}`);
      return mapItems(res.data).items;
    },
  });
}
