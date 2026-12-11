import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/shared/lib/api/client';
import { useTenantStore } from '@/core/tenant/store';
import { ProductDetailView } from '@/modules/inventory/views/ProductDetailView';
import { InventoryListView } from '@/modules/inventory/views/InventoryListView';
import { StockAdjustmentForm } from '@/modules/inventory/components/StockAdjustmentForm';

vi.mock('@/core/auth/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/core/services/toast-service', () => ({
  toastService: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/modules/inventory/components/ProductImageGallery', () => ({
  ProductImageGallery: () => null,
}));
vi.mock('@/modules/inventory/components/ProductBarcodeLabel', () => ({
  ProductBarcodeLabel: () => null,
}));
vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryList: () => ({
    refetch: vi.fn(),
    isFetching: false,
    isLoading: false,
    items: [],
    total: 0,
  }),
  useInventoryProducts: () => ({ data: [] }),
}));
vi.mock('@/modules/inventory/store/inventory-store', () => ({
  useInventoryStore: () => ({
    filter: '',
    categoryFilter: '',
    brandFilter: '',
    statusFilter: 'all',
    setFilter: vi.fn(),
    setCategoryFilter: vi.fn(),
    setBrandFilter: vi.fn(),
    setStatusFilter: vi.fn(),
    setSort: vi.fn(),
    sortColumn: null,
    sortDirection: 'asc',
    page: 1,
    pageSize: 25,
    setPage: vi.fn(),
    setPageSize: vi.fn(),
  }),
}));
vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url === '/inventory/products/p-1') {
        return Promise.resolve({
          data: {
            id: 'p-1',
            sku: 'SKU-1',
            name: 'Taladro',
            barcode: null,
            categoryId: 'cat-1',
            brandId: 'brand-1',
            taxId: 'tax-1',
            unitPrice: 25,
            costPrice: 10,
            isService: false,
            isActive: true,
            baseUnit: 'unidad',
            purchaseUnit: 'caja',
            conversionFactor: 4,
            minStock: 2,
            maxStock: 50,
            reorderPoint: 5,
          },
        });
      }
      return Promise.resolve({ data: [] });
    }),
    post: vi.fn().mockResolvedValue({ data: { id: 'created' } }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useTenantStore.setState({ activeTenantId: 't-1' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('unified quantity step', () => {
  it('uses a 0.01 step for every numeric field in product detail edit mode', async () => {
    render(
      <MemoryRouter initialEntries={['/inventory/p-1']}>
        <Routes>
          <Route path="/inventory/:id" element={<ProductDetailView />} />
        </Routes>
      </MemoryRouter>,
      { wrapper },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    for (const label of [
      'Conversión a unidad base',
      'Stock mínimo',
      'Stock máximo',
      'Punto de reorden',
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('step', '0.01');
    }
  });

  it('uses a 0.01 step for the conversion factor in the product creation form', () => {
    render(
      <MemoryRouter>
        <InventoryListView />
      </MemoryRouter>,
      { wrapper },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto' }));

    expect(document.querySelector('#product-conversion')).toHaveAttribute('step', '0.01');
  });

  it('allows fractional precision for the stock adjustment quantity', () => {
    render(
      <StockAdjustmentForm
        balance={null}
        balances={[]}
        products={[]}
        warehouses={[]}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />,
      { wrapper },
    );

    expect(screen.getByLabelText('Cantidad')).toHaveAttribute('step', 'any');
  });
});
