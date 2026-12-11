import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InventoryListView } from '@/modules/inventory/views/InventoryListView';

const { gridProps, store } = vi.hoisted(() => ({
  gridProps: { current: null as any },
  store: {
    filter: '',
    categoryFilter: '',
    brandFilter: '',
    statusFilter: 'all',
    setFilter: vi.fn(),
    setCategoryFilter: vi.fn(),
    setBrandFilter: vi.fn(),
    setStatusFilter: vi.fn(),
    setSort: vi.fn(),
    setPage: vi.fn(),
    setPageSize: vi.fn(),
  },
}));

vi.mock('@/core/auth/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: (props: any) => {
    gridProps.current = props;
    const { data, columns, selection } = props;
    return (
      <table>
        <thead>
          <tr>
            {selection && (
              <th>
                <input
                  type="checkbox"
                  aria-label={selection.selectAllLabel}
                  checked={data.length > 0 && data.every(selection.isSelected)}
                  onChange={() => selection.onToggleAll(data)}
                />
              </th>
            )}
            {columns.map((column: any) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row: any) => (
            <tr key={row.id}>
              {selection && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={selection.getRowLabel(row)}
                    checked={selection.isSelected(row)}
                    onChange={() => selection.onToggleRow(row)}
                  />
                </td>
              )}
              {columns.map((column: any) => (
                <td key={column.key}>
                  {column.render
                    ? column.render(row[column.key], row)
                    : String(row[column.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  },
}));
vi.mock('@/modules/inventory/components/InventorySummaryCards', () => ({
  InventorySummaryCards: () => null,
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryList: () => ({
    refetch: vi.fn(),
    isFetching: false,
    isLoading: false,
    isError: false,
    error: null,
    total: 2,
    items: [
      {
        id: 'p-1',
        sku: 'SKU-1',
        name: 'Taladro',
        category: 'Herramientas',
        stock: 5,
        unitPrice: 100,
        averageCost: 60,
        isActive: true,
        status: 'approved',
      },
      {
        id: 'p-2',
        sku: 'SKU-2',
        name: 'Destornillador',
        category: 'Herramientas',
        stock: 9,
        unitPrice: 20,
        averageCost: 10,
        isActive: true,
        status: 'approved',
      },
    ],
  }),
}));
vi.mock('@/modules/inventory/store/inventory-store', () => ({
  useInventoryStore: () => ({
    ...store,
    sortColumn: null,
    sortDirection: 'asc',
    page: 1,
    pageSize: 50,
  }),
}));
vi.mock('@/modules/inventory/hooks/useProductImage', () => ({
  useProductImages: () => ({ data: [] }),
  useUploadProductImages: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/shared/hooks/useCategories', () => ({
  useCategories: () => ({ data: [{ id: 'cat-1', name: 'Herramientas' }] }),
}));
vi.mock('@/modules/inventory/hooks/useBrands', () => ({
  useBrands: () => ({ data: [{ id: 'brand-1', name: 'Truper' }] }),
  useCreateBrand: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/inventory/hooks/useProduct', () => ({
  useProductSuppliers: () => ({ data: [] }),
}));
vi.mock('@/shared/lib/api/client', () => ({
  default: { get: vi.fn().mockResolvedValue({ data: [] }), post: vi.fn() },
}));

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <InventoryListView />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  store.categoryFilter = '';
  store.brandFilter = '';
  store.statusFilter = 'all';
  store.setCategoryFilter.mockImplementation((value) => {
    store.categoryFilter = value;
  });
  store.setBrandFilter.mockImplementation((value) => {
    store.brandFilter = value;
  });
  store.setStatusFilter.mockImplementation((value) => {
    store.statusFilter = value;
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  gridProps.current = null;
});

describe('product table layout', () => {
  it('puts image before name and shows SKU underneath the name', () => {
    renderView();
    const keys = gridProps.current.columns.map((column: any) => column.key);
    expect(keys).toEqual([
      'image',
      'name',
      'category',
      'stock',
      'averageCost',
      'unitPrice',
      'isActive',
    ]);

    const nameCell = screen
      .getAllByRole('cell', { name: /Taladro/ })
      .find((cell) => cell.textContent?.includes('SKU-1'));
    expect(nameCell?.textContent).toContain('SKU-1');
    expect(nameCell?.querySelector('.text-text-secondary')?.textContent).toBe('SKU-1');
  });

  it('selects a single product from its checkbox', () => {
    renderView();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar Taladro' }));
    expect(screen.getByText('1 seleccionados')).toBeTruthy();
    expect(
      (screen.getByRole('checkbox', { name: 'Seleccionar Taladro' }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it('selects and clears all products at once', () => {
    renderView();
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar todos los productos de esta página' }),
    );
    expect(screen.getByText('2 seleccionados')).toBeTruthy();
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Seleccionar todos los productos de esta página',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }));
    expect(screen.queryByText('2 seleccionados')).toBeNull();
  });

  it('renders category, brand and status filters without the categories shortcut', () => {
    renderView();
    fireEvent.change(screen.getByLabelText('Filtrar por categoría'), {
      target: { value: 'cat-1' },
    });
    fireEvent.change(screen.getByLabelText('Filtrar por marca'), { target: { value: 'brand-1' } });
    fireEvent.change(screen.getByLabelText('Filtrar por estado'), {
      target: { value: 'inactive' },
    });

    expect(store.setCategoryFilter).toHaveBeenCalledWith('cat-1');
    expect(store.setBrandFilter).toHaveBeenCalledWith('brand-1');
    expect(store.setStatusFilter).toHaveBeenCalledWith('inactive');
    expect(screen.queryByRole('button', { name: 'Categorías' })).toBeNull();
  });

  it('lets the search input grow to the available width', () => {
    renderView();
    const search = screen.getByLabelText('Buscar');
    expect(search.className).toContain('flex-1');
    expect(search.className).not.toContain('sm:w-64');
  });
});
