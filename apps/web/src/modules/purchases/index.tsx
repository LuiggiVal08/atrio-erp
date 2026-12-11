import { ShoppingBag, RotateCcw, Tags, BarChart3, FileText } from 'lucide-react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';

import { PriceListDetailView } from './views/PriceListDetailView';
import { PriceListListView } from './views/PriceListListView';
import { PurchaseInvoiceDetailView } from './views/PurchaseInvoiceDetailView';
import { PurchaseInvoiceFormView } from './views/PurchaseInvoiceFormView';
import { PurchaseInvoiceListView } from './views/PurchaseInvoiceListView';
import { PurchaseOrderDetailView } from './views/PurchaseOrderDetailView';
import { PurchaseOrderFormView } from './views/PurchaseOrderFormView';
import { PurchaseOrderListView } from './views/PurchaseOrderListView';
import { PurchaseReturnListView } from './views/PurchaseReturnListView';
import { PurchasingMetricsView } from './views/PurchasingMetricsView';

export function PurchasingModule() {
  return (
    <Routes>
      <Route element={<PurchasingLayout />}>
        <Route index element={<PurchaseOrderListView />} />
        <Route path="new" element={<PurchaseOrderFormView />} />
        <Route path="invoices" element={<PurchaseInvoiceListView />} />
        <Route path="invoices/new" element={<PurchaseInvoiceFormView />} />
        <Route path="invoices/:id" element={<PurchaseInvoiceDetailView />} />
        <Route path="returns" element={<PurchaseReturnListView />} />
        <Route path="price-lists" element={<PriceListListView />} />
        <Route path="price-lists/:id" element={<PriceListDetailView />} />
        <Route path="metrics" element={<PurchasingMetricsView />} />
        <Route path="orders/:id" element={<PurchaseOrderDetailView />} />
        <Route path=":id" element={<PurchaseOrderDetailView />} />
      </Route>
      <Route path="*" element={<Navigate to="/purchasing" replace />} />
    </Routes>
  );
}

function PurchasingLayout() {
  const sections = [
    { to: '/purchasing', label: 'Órdenes', icon: ShoppingBag, end: true },
    { to: '/purchasing/invoices', label: 'Facturas', icon: FileText },
    { to: '/purchasing/returns', label: 'Devoluciones', icon: RotateCcw },
    { to: '/purchasing/price-lists', label: 'Listas de precios', icon: Tags },
    { to: '/purchasing/metrics', label: 'Métricas', icon: BarChart3 },
  ];

  return (
    <div className="flex h-full flex-col">
      <Tabs
        items={sections.map(({ to, label, icon, end }) => ({
          id: to,
          to,
          end,
          label,
          icon,
        }))}
        size="sm"
        ariaLabel="Secciones de compras"
        className="shrink-0 px-6"
      />
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}

export default PurchasingModule;
