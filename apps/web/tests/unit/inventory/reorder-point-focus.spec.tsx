import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReorderPointListView } from '@/modules/inventory/views/ReorderPointListView';

const scrollSpy = vi.hoisted(() => vi.fn());

function renderList(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/inventory/reorder-points" element={<ReorderPointListView />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  scrollSpy.mockReset();
  Element.prototype.scrollIntoView = scrollSpy;
});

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
      {
        productId: 'prod-2',
        warehouseId: 'wh-1',
        currentQuantity: 1,
        minQuantity: 5,
        maxQuantity: 12,
        suggestedQuantity: 11,
        productName: 'Codo PVC',
        productSku: 'PVC-002',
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
      { id: 'prod-1', sku: 'PVC-001', name: 'Tubo PVC', primarySupplierId: 'sup-1' },
      { id: 'prod-2', sku: 'PVC-002', name: 'Codo PVC', primarySupplierId: 'sup-1' },
    ],
  }),
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [{ id: 'wh-1', name: 'Central' }] }),
}));

describe('reorder point KPI focus', () => {
  it('scrolls to the low-stock section when arriving from the KPI link', async () => {
    renderList('/inventory/reorder-points?focus=low-stock');

    await waitFor(() => expect(scrollSpy).toHaveBeenCalled());
  });

  it('selects the matching low-stock row on a SKU deep link', async () => {
    renderList('/inventory/reorder-points?focus=low-stock&sku=PVC-001');

    const tube = await screen.findByRole('checkbox', { name: /Tubo PVC/ });
    const elbow = screen.getByRole('checkbox', { name: /Codo PVC/ });

    await waitFor(() => expect((tube as HTMLInputElement).checked).toBe(true));
    expect((elbow as HTMLInputElement).checked).toBe(false);
  });
});
