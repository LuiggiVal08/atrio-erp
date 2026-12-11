import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReorderPointListView } from '@/modules/inventory/views/ReorderPointListView';

const { navigate, createTransfer, success } = vi.hoisted(() => ({
  navigate: vi.fn(),
  createTransfer: vi.fn().mockResolvedValue({}),
  success: vi.fn(),
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navigate };
});

vi.mock('@/core/services/toast-service', () => ({
  toastService: { success, error: vi.fn() },
}));

vi.mock('@/modules/inventory/hooks/useReorderPoints', () => ({
  useReorderPoints: () => ({
    data: [],
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useLowStock: () => ({
    data: [
      {
        productId: 'prod-1',
        warehouseId: 'wh-1',
        currentQuantity: 2,
        minQuantity: 5,
        maxQuantity: 12,
        productName: 'Tubo PVC',
        productSku: 'PVC-001',
        warehouseName: 'Almacén Central',
      },
      {
        productId: 'prod-4',
        warehouseId: 'wh-1',
        currentQuantity: 1,
        minQuantity: 4,
        maxQuantity: 10,
        productName: 'Conector PVC',
        productSku: 'PVC-004',
        warehouseName: 'Almacén Central',
      },
      {
        productId: 'prod-3',
        warehouseId: 'wh-2',
        currentQuantity: 1,
        minQuantity: 4,
        maxQuantity: 10,
        productName: 'Pintura',
        productSku: 'PIN-001',
        warehouseName: 'Almacén Norte',
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useReplenishmentAdvice: () => ({
    data: [
      {
        productId: 'prod-1',
        warehouseId: 'wh-1',
        need: 10,
        action: 'transfer+buy',
        transfers: [
          {
            fromWarehouseId: 'wh-2',
            fromWarehouseName: 'Almacén Norte',
            availableQuantity: 8,
            protectedQuantity: 5,
            transferableQuantity: 3,
            quantity: 3,
          },
        ],
        buyQuantity: 7,
      },
      {
        productId: 'prod-4',
        warehouseId: 'wh-1',
        need: 9,
        action: 'transfer',
        transfers: [
          {
            fromWarehouseId: 'wh-2',
            fromWarehouseName: 'Almacén Norte',
            availableQuantity: 12,
            protectedQuantity: 5,
            transferableQuantity: 7,
            quantity: 5,
          },
        ],
        buyQuantity: 0,
      },
      {
        productId: 'prod-3',
        warehouseId: 'wh-2',
        need: 9,
        action: 'transfer',
        transfers: [
          {
            fromWarehouseId: 'wh-3',
            fromWarehouseName: 'Almacén Sur',
            availableQuantity: 10,
            protectedQuantity: 1,
            transferableQuantity: 9,
            quantity: 9,
          },
        ],
        buyQuantity: 0,
      },
    ],
    refetch: vi.fn(),
  }),
  useSetReorderPoint: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteReorderPoint: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('@/modules/inventory/hooks/useTransfers', () => ({
  useCreateTransfer: () => ({ mutateAsync: createTransfer, isPending: false }),
}));

vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({
    data: [
      {
        id: 'prod-1',
        sku: 'PVC-001',
        name: 'Tubo PVC',
        category: 'Fontanería',
        brand: 'Rotoplas',
        primarySupplierId: 'sup-1',
      },
      {
        id: 'prod-4',
        sku: 'PVC-004',
        name: 'Conector PVC',
        category: 'Fontanería',
        brand: 'Rotoplas',
        primarySupplierId: 'sup-1',
      },
      {
        id: 'prod-3',
        sku: 'PIN-001',
        name: 'Pintura',
        category: 'Pinturas',
        brand: 'Sherwin',
        primarySupplierId: 'sup-2',
      },
    ],
  }),
}));

vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({
    data: [
      { id: 'wh-1', name: 'Almacén Central' },
      { id: 'wh-2', name: 'Almacén Norte' },
      { id: 'wh-3', name: 'Almacén Sur' },
    ],
  }),
}));

function renderView() {
  render(
    <MemoryRouter>
      <ReorderPointListView />
    </MemoryRouter>,
  );
}

function filterSelect(label: string) {
  return screen
    .getByText(`${label}:`)
    .closest('label')
    ?.querySelector('select') as HTMLSelectElement;
}

beforeEach(() => {
  navigate.mockReset();
  createTransfer.mockClear();
  success.mockClear();
});

afterEach(cleanup);

describe('bulk replenishment', () => {
  it('groups alerts by warehouse and filters them by category or brand', () => {
    renderView();

    expect(screen.getByText('Almacén Central')).toBeTruthy();
    expect(screen.getByText('Almacén Norte')).toBeTruthy();

    fireEvent.change(filterSelect('Categoría'), { target: { value: 'Pinturas' } });
    expect(screen.queryByText('Almacén Central')).toBeNull();
    expect(screen.getByText('Almacén Norte')).toBeTruthy();

    fireEvent.change(filterSelect('Categoría'), { target: { value: '' } });
    fireEvent.change(filterSelect('Marca'), { target: { value: 'Rotoplas' } });
    expect(screen.getByText('Almacén Central')).toBeTruthy();
    expect(screen.queryByText('Almacén Norte')).toBeNull();
  });

  it('keeps the checkbox selection inside a single warehouse', () => {
    renderView();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar Tubo PVC en Almacén Central' }),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar Pintura en Almacén Norte' }));

    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Seleccionar Tubo PVC en Almacén Central',
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Seleccionar Pintura en Almacén Norte',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByText('1 productos · Almacén Norte')).toBeTruthy();
  });

  it('opens one purchase order draft per supplier with all selected lines', async () => {
    renderView();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar Tubo PVC en Almacén Central' }),
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar Conector PVC en Almacén Central' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Comprar seleccionados' }));

    expect(await screen.findByText('Proveedor: sup-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir orden' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    const url = navigate.mock.calls[0][0] as string;
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(params.get('supplierId')).toBe('sup-1');
    expect(params.get('warehouseId')).toBe('wh-1');
    expect(JSON.parse(params.get('items') ?? '[]')).toEqual([
      { productId: 'prod-1', quantity: 7, warehouseId: 'wh-1' },
    ]);
  });

  it('creates suggested transfers grouped by source warehouse', async () => {
    renderView();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar Tubo PVC en Almacén Central' }),
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar Conector PVC en Almacén Central' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Transferir seleccionados' }));

    expect(await screen.findByText('Desde Almacén Norte')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Crear transferencias' }));

    await waitFor(() => expect(createTransfer).toHaveBeenCalledTimes(2));
    expect(createTransfer).toHaveBeenCalledWith({
      productId: 'prod-1',
      fromWarehouseId: 'wh-2',
      toWarehouseId: 'wh-1',
      quantity: 3,
    });
    expect(createTransfer).toHaveBeenCalledWith({
      productId: 'prod-4',
      fromWarehouseId: 'wh-2',
      toWarehouseId: 'wh-1',
      quantity: 5,
    });
    expect(success).toHaveBeenCalled();
  });
});
