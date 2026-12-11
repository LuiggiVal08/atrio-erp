import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '@/core/auth/store';
import type { StockLotExpirationStatus } from '@/modules/inventory/hooks/useStockMovements';
import { StockMovementsView } from '@/modules/inventory/views/StockMovementsView';

const mockLots = (
  ['ACTIVE', 'EXPIRING', 'EXPIRED', 'NO_EXPIRATION'] as StockLotExpirationStatus[]
).map((expirationStatus, index) => ({
  id: `lot-${index + 1}`,
  productId: 'prod-1',
  warehouseId: 'wh-1',
  lotNumber: `L-${index + 1}`,
  serialNumber: null,
  expirationDate: expirationStatus === 'NO_EXPIRATION' ? null : '2027-01-01T00:00:00.000Z',
  expirationStatus,
  quantity: 10,
  supplierId: null,
  supplierName: null,
  purchaseOrderId: null,
  purchaseOrderNumber: null,
  purchaseLineId: null,
  purchaseOperationId: null,
  unitCost: null,
  currency: null,
  conversionFactor: null,
  receivedQuantity: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  product: { id: 'prod-1', name: 'Producto Prueba', sku: 'SKU-1', baseUnit: 'unidad' },
  warehouse: { id: 'wh-1', name: 'Almacén Central', code: 'AC', branchId: 'br-1' },
}));

vi.mock('@/core/auth/usePermission', () => ({
  usePermission: () => false,
}));

vi.mock('@/shared/hooks/useReferenceCurrency', () => ({
  useReferenceCurrency: () => 'USD',
}));

vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({ data: [] }),
}));

vi.mock('@/modules/inventory/hooks/useBranches', () => ({
  useBranches: () => ({ data: [] }),
}));

vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [] }),
}));

vi.mock('@/modules/inventory/hooks/useStockMovements', () => ({
  useStockBalances: () => ({
    data: [],
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAllStockMovements: () => ({
    data: { items: [], total: 0, page: 1, pageSize: 25 },
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAllStockLots: () => ({
    data: { items: mockLots, total: mockLots.length, page: 1, pageSize: 25 },
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useStockLot: () => ({ data: undefined, isLoading: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({
    data,
    columns,
  }: {
    data: typeof mockLots;
    columns: Array<{
      key: string;
      render?: (v: unknown, row: (typeof mockLots)[number]) => ReactNode;
    }>;
  }) => (
    <div data-testid="mock-grid">
      {data.map((row) => (
        <div key={row.id}>
          {columns.map((col) => (
            <span key={col.key}>
              {col.render
                ? col.render((row as Record<string, unknown>)[col.key], row)
                : String((row as Record<string, unknown>)[col.key] ?? '')}
            </span>
          ))}
        </div>
      ))}
    </div>
  ),
}));

function renderLotsView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/inventory/stock?tab=lots']}>
        <StockMovementsView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StockMovementsView lots expiration status i18n', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: {
        id: 'u-1',
        email: 'test@example.com',
        name: 'Test',
        role: 'ADMIN',
        locale: 'es',
      } as never,
    });
  });

  afterEach(cleanup);

  it('renders localized expiration status labels in filter options and lot rows in Spanish', () => {
    renderLotsView();

    expect(screen.queryAllByText(/statusNo_expiration/i)).toHaveLength(0);

    const select = screen.getByRole('combobox', { name: 'Estado de caducidad' });
    const optionTexts = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(optionTexts).toEqual([
      'Todos los estados',
      'Vigente',
      'Por caducar',
      'Caducado',
      'Sin caducidad',
    ]);

    const grid = screen.getByTestId('mock-grid');
    expect(grid.textContent).toContain('Vigente');
    expect(grid.textContent).toContain('Por caducar');
    expect(grid.textContent).toContain('Caducado');
    expect(grid.textContent).toContain('Sin caducidad');
  });

  it('renders localized expiration status labels in English', () => {
    useAuthStore.setState({
      user: {
        id: 'u-1',
        email: 'test@example.com',
        name: 'Test',
        role: 'ADMIN',
        locale: 'en',
      } as never,
    });

    renderLotsView();

    expect(screen.queryAllByText(/statusNo_expiration/i)).toHaveLength(0);

    const select = screen.getByRole('combobox', { name: 'Expiration status' });
    const optionTexts = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(optionTexts).toEqual([
      'All statuses',
      'Active',
      'Expiring soon',
      'Expired',
      'No expiration',
    ]);

    const grid = screen.getByTestId('mock-grid');
    expect(grid.textContent).toContain('No expiration');
  });
});
