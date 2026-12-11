import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReorderPointListView } from '@/modules/inventory/views/ReorderPointListView';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderList() {
  render(
    <MemoryRouter initialEntries={['/inventory/reorder-points']}>
      <LocationProbe />
      <Routes>
        <Route path="/inventory/reorder-points" element={<ReorderPointListView />} />
      </Routes>
    </MemoryRouter>,
  );
}

function emittedParams() {
  return new URLSearchParams(screen.getByTestId('location').textContent ?? '');
}

async function chooseReplenishment(action: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Reponer' }));
  fireEvent.click(await screen.findByText(action));
}

afterEach(cleanup);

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
        suggestedQuantity: 10,
        productName: 'Tubo PVC',
        productSku: 'PVC-001',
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
    data: [{ id: 'prod-1', sku: 'PVC-001', name: 'Tubo PVC', primarySupplierId: 'sup-1' }],
  }),
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [{ id: 'wh-1', name: 'Central' }] }),
}));

describe('replenishment deep link emitter', () => {
  it('emits the alert warehouse as destinationWarehouseId for transfers', async () => {
    renderList();

    await chooseReplenishment('Transferir');

    await waitFor(() => {
      expect(Object.fromEntries(emittedParams())).toEqual({
        productId: 'prod-1',
        destinationWarehouseId: 'wh-1',
        quantity: '10',
      });
    });
  });

  it('emits the params the purchase form consumes to build an order line', async () => {
    renderList();

    await chooseReplenishment('Comprar');

    await waitFor(() => {
      expect(Object.fromEntries(emittedParams())).toEqual({
        sku: 'PVC-001',
        supplierId: 'sup-1',
        productId: 'prod-1',
        quantity: '10',
        warehouseId: 'wh-1',
      });
    });
  });
});
