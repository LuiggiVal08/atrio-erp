import { create } from 'zustand';

import type { DocumentStatus } from '@/core/components/DocumentStateBadge';

export interface InventoryProduct {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  brandId?: string | null;
  brand?: string;
  category: string;
  stock: number;
  unitPrice: number;
  averageCost: number;
  taxRate?: number;
  supplierId?: string | null;
  supplierSku?: string | null;
  supplierUnitCost?: number;
  supplierLeadTimeDays?: number | null;
  baseUnit?: string;
  purchaseUnit?: string | null;
  conversionFactor?: number;
  primarySupplierId?: string;
  isService?: boolean;
  inventoryBehavior?: 'RESALE' | 'INPUT' | 'ELABORATED' | 'SERVICE';
  inputBehavior?: 'SOLO_CONSUMO' | 'SOLO_VENTA' | 'AMBOS';
  blockOnNoStock?: boolean;
  minStock?: number;
  maxStock?: number | null;
  reorderPoint?: number;
  isActive: boolean;
  status: DocumentStatus;
}

export type ProductStatusFilter = 'all' | 'active' | 'inactive';

interface InventoryState {
  filter: string;
  categoryFilter: string;
  brandFilter: string;
  statusFilter: ProductStatusFilter;
  sortColumn: keyof InventoryProduct | null;
  sortDirection: 'asc' | 'desc';
  page: number;
  pageSize: number;
  setFilter: (filter: string) => void;
  setCategoryFilter: (categoryId: string) => void;
  setBrandFilter: (brandId: string) => void;
  setStatusFilter: (status: ProductStatusFilter) => void;
  setSort: (column: keyof InventoryProduct) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
}

export const useInventoryStore = create<InventoryState>((set) => ({
  filter: '',
  categoryFilter: '',
  brandFilter: '',
  statusFilter: 'all',
  sortColumn: null,
  sortDirection: 'asc',
  page: 1,
  pageSize: 50,
  setFilter: (filter) => set({ filter, page: 1 }),
  setCategoryFilter: (categoryFilter) => set({ categoryFilter, page: 1 }),
  setBrandFilter: (brandFilter) => set({ brandFilter, page: 1 }),
  setStatusFilter: (statusFilter) => set({ statusFilter, page: 1 }),
  setSort: (column) =>
    set((s) => ({
      sortColumn: column,
      sortDirection: s.sortColumn === column && s.sortDirection === 'asc' ? 'desc' : 'asc',
      page: 1,
    })),
  setPage: (page) => set({ page }),
  setPageSize: (pageSize) => set({ pageSize, page: 1 }),
}));
