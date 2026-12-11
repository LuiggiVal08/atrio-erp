import {
  Package,
  Warehouse,
  Store,
  PackageSearch,
  ArrowRightLeft,
  BellRing,
  Tag,
  Tags,
} from 'lucide-react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';
import { ProductionEntryListView } from '@/modules/production/views/ProductionEntryListView';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { BranchDetailView } from './views/BranchDetailView';
import { BranchListView } from './views/BranchListView';
import { BrandListView } from './views/BrandListView';
import { CategoryDetailView } from './views/CategoryDetailView';
import { CategoryListView } from './views/CategoryListView';
import { InventoryListView } from './views/InventoryListView';
import { ProductDetailView } from './views/ProductDetailView';
import { ReorderPointListView } from './views/ReorderPointListView';
import { StockMovementsView } from './views/StockMovementsView';
import { TransferListView } from './views/TransferListView';
import { WarehouseDetailView } from './views/WarehouseDetailView';
import { WarehouseListView } from './views/WarehouseListView';

export function InventoryModule() {
  return (
    <Routes>
      <Route element={<InventoryLayout />}>
        <Route index element={<Navigate to="stock" replace />} />
        <Route path="new" element={<Navigate to="products" replace />} />
        <Route path=":id/edit" element={<Navigate to="products" replace />} />
        <Route path="products" element={<InventoryListView />} />
        <Route path=":id" element={<ProductDetailView />} />
        <Route path="warehouses" element={<WarehouseListView />} />
        <Route path="warehouses/:id" element={<WarehouseDetailView />} />
        <Route path="branches" element={<BranchListView />} />
        <Route path="branches/:id" element={<BranchDetailView />} />
        <Route path="stock" element={<StockMovementsView />} />
        <Route path="categories" element={<CategoryListView />} />
        <Route path="categories/:id" element={<CategoryDetailView />} />
        <Route path="brands" element={<BrandListView />} />
        <Route path="transfers" element={<TransferListView />} />
        <Route path="production" element={<ProductionEntryListView />} />
        <Route path="reorder-points" element={<ReorderPointListView />} />
      </Route>
      <Route path="*" element={<Navigate to="/inventory" replace />} />
    </Routes>
  );
}

function InventoryLayout() {
  const { t } = useTranslation();
  const sections = [
    { id: 'stock', to: '/inventory/stock', label: t('inventory.nav.stock'), icon: PackageSearch },
    {
      id: 'transfers',
      to: '/inventory/transfers',
      label: t('inventory.nav.transfers'),
      icon: ArrowRightLeft,
    },
    { id: 'production', to: '/inventory/production', label: t('production.title'), icon: Package },
    {
      id: 'reorder-points',
      to: '/inventory/reorder-points',
      label: t('inventory.nav.reorderPoints'),
      icon: BellRing,
    },
    {
      id: 'warehouses',
      to: '/inventory/warehouses',
      label: t('inventory.nav.warehouses'),
      icon: Warehouse,
    },
    { id: 'branches', to: '/inventory/branches', label: t('inventory.nav.branches'), icon: Store },
    {
      id: 'products',
      to: '/inventory/products',
      label: t('inventory.nav.products'),
      icon: Package,
    },
    { id: 'brands', to: '/inventory/brands', label: t('inventory.nav.brands'), icon: Tag },
    {
      id: 'categories',
      to: '/inventory/categories',
      label: t('inventory.nav.categories'),
      icon: Tags,
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <Tabs
        items={sections}
        size="sm"
        ariaLabel={t('inventory.nav.aria')}
        className="shrink-0 px-6"
      />
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}

export default InventoryModule;
