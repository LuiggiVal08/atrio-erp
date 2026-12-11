import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReorderPointListView } from '@/modules/inventory/views/ReorderPointListView';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navigate };
});

vi.mock('@/modules/inventory/hooks/useReorderPoints', () => ({
  useReorderPoints: () => ({
    data: [
      {
        id: 'rp-1',
        productId: 'prod-1',
        warehouseId: 'wh-1',
        minQuantity: 5,
        maxQuantity: 12,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'rp-2',
        productId: 'prod-2',
        warehouseId: 'wh-2',
        minQuantity: 3,
        maxQuantity: 9,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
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
        suggestedQuantity: 10,
        productName: 'Tubo PVC',
        productSku: 'PVC-001',
        warehouseName: 'Almacén Central',
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useReplenishmentAdvice: () => ({ data: [], refetch: vi.fn() }),
  useSetReorderPoint: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteReorderPoint: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('@/modules/inventory/hooks/useTransfers', () => ({
  useCreateTransfer: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({
    data: [
      {
        id: 'prod-1',
        sku: 'PVC-001',
        name: 'Tubo PVC',
        primarySupplierId: 'supplier-1',
      },
    ],
  }),
}));

vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [{ id: 'wh-1', name: 'Almacén Central' }] }),
}));

function renderView() {
  return render(
    <MemoryRouter>
      <ReorderPointListView />
    </MemoryRouter>,
  );
}

function queryParams(url: string) {
  return new URLSearchParams(url.slice(url.indexOf('?') + 1));
}

describe('reorder point replenishment action', () => {
  beforeEach(() => navigate.mockReset());
  afterEach(cleanup);

  it('offers Reponer only for rows with an active low-stock alert', () => {
    renderView();
    expect(screen.getAllByRole('button', { name: /reponer/i })).toHaveLength(1);
  });

  it('navigates to the transfer flow with the SKU and suggested quantity', async () => {
    const user = userEvent.setup();
    renderView();

    await user.click(screen.getByRole('button', { name: /reponer/i }));
    await user.click(await screen.findByRole('menuitem', { name: /transferir/i }));

    expect(navigate).toHaveBeenCalledTimes(1);
    const url = navigate.mock.calls[0][0] as string;
    expect(url.startsWith('/inventory/transfers?')).toBe(true);
    expect(queryParams(url).get('productId')).toBeTruthy();
    expect(queryParams(url).get('destinationWarehouseId')).toBeTruthy();
    expect(queryParams(url).get('quantity')).toBe('10');
  });

  it('navigates to the purchase order flow with SKU, quantity and primary supplier', async () => {
    const user = userEvent.setup();
    renderView();

    await user.click(screen.getByRole('button', { name: /reponer/i }));
    await user.click(await screen.findByRole('menuitem', { name: /comprar/i }));

    expect(navigate).toHaveBeenCalledTimes(1);
    const url = navigate.mock.calls[0][0] as string;
    expect(url.startsWith('/purchasing/new?')).toBe(true);
    expect(queryParams(url).get('sku')).toBe('PVC-001');
    expect(queryParams(url).get('supplierId')).toBe('supplier-1');
    expect(queryParams(url).get('productId')).toBe('prod-1');
    expect(queryParams(url).get('quantity')).toBe('10');
    expect(queryParams(url).get('warehouseId')).toBe('wh-1');
  });
});
