import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PriceListDetailView } from '@/modules/purchases/views/PriceListDetailView';

const { addMutateAsync, removeMutate, priceList, items } = vi.hoisted(() => ({
  addMutateAsync: vi.fn(),
  removeMutate: vi.fn(),
  priceList: {
    id: 'list-1',
    tenantId: 'tenant-1',
    name: 'Compra anual',
    type: 'purchase',
    currency: 'VED',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  items: [
    {
      id: 'item-1',
      priceListId: 'list-1',
      productId: 'p1',
      unitPrice: 12.5,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
}));

vi.mock('@/modules/purchases/hooks/usePriceLists', () => ({
  usePriceList: () => ({ data: priceList, isLoading: false, refetch: vi.fn(), isFetching: false }),
  usePriceListItems: () => ({ data: items, isLoading: false }),
  useAddPriceListItem: () => ({ mutateAsync: addMutateAsync, isPending: false }),
  useRemovePriceListItem: () => ({ mutate: removeMutate, isPending: false }),
}));

vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({ data: [{ id: 'p1', sku: 'SKU-1', name: 'Tubo PVC' }] }),
}));

function renderDetail() {
  render(
    <MemoryRouter initialEntries={['/purchasing/price-lists/list-1']}>
      <Routes>
        <Route path="/purchasing/price-lists/:id" element={<PriceListDetailView />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PriceListDetailView', () => {
  it('renders type, currency and items', () => {
    renderDetail();

    expect(screen.getByRole('heading', { name: 'Compra anual' })).toBeTruthy();
    expect(screen.getByText('Compra')).toBeTruthy();
    expect(screen.getByText('VES')).toBeTruthy();
    expect(screen.getByText('p1')).toBeTruthy();
  });

  it('formats list item prices with the currency symbol', () => {
    renderDetail();
    expect(screen.getByText('Bs. 12,50')).toBeTruthy();
  });

  it('adds an item with the list price list id', async () => {
    addMutateAsync.mockResolvedValueOnce({});
    renderDetail();

    fireEvent.change(screen.getByLabelText(/ID Producto/), { target: { value: 'p1' } });
    fireEvent.change(screen.getByLabelText(/Precio unitario/), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar producto' }));

    await waitFor(() =>
      expect(addMutateAsync).toHaveBeenCalledWith({
        priceListId: 'list-1',
        productId: 'p1',
        unitPrice: 20,
      }),
    );
  });
});
