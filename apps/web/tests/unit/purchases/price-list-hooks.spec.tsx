import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import {
  useAddPriceListItem,
  usePriceListCatalogProducts,
  usePriceListRevisions,
  useUpdatePriceListItem,
} from '@/modules/purchases/hooks/usePriceLists';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => {
  vi.resetAllMocks();
  useTenantStore.getState().setActiveTenant('tenant-1');
});

describe('price list revision hooks', () => {
  it('loads the immutable revision history from the revisions endpoint', async () => {
    const revisions = [
      {
        revisionId: 'rev-2',
        revisionNumber: 2,
        createdAt: '2026-02-01T00:00:00.000Z',
        currency: 'USD',
        isActive: true,
        itemCount: 3,
      },
    ];
    vi.mocked(api.get).mockResolvedValue({ data: { data: revisions } });
    const { wrapper } = setup();

    const { result } = renderHook(() => usePriceListRevisions('list-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/purchasing/price-lists/list-1/revisions');
    expect(result.current.revisions).toEqual(revisions);
  });

  it('searches the full active catalog with deferred server filtering', async () => {
    const products = [
      { id: 'p1', sku: 'P-1', name: 'Tubo', supplierId: 'v1' },
      { id: 'p2', sku: 'P-2', name: 'Conector', supplierId: 'v2' },
    ];
    vi.mocked(api.get).mockResolvedValue({ data: { items: products, total: 2 } });
    const { wrapper } = setup();

    const { result } = renderHook(() => usePriceListCatalogProducts('tubo'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith(
      '/inventory/products?search=tubo&pageSize=50&isActive=true',
    );
    expect(result.current.products).toEqual(products);
    expect(result.current.total).toBe(2);
  });

  it('keeps previous catalog data while a deferred search is in flight', async () => {
    const first = [{ id: 'p1', sku: 'P-1', name: 'Tubo' }];
    vi.mocked(api.get)
      .mockResolvedValueOnce({ data: { items: first, total: 1 } })
      .mockImplementationOnce(() => new Promise(() => {}));
    const { wrapper } = setup();

    const { result, rerender } = renderHook(({ search }) => usePriceListCatalogProducts(search), {
      initialProps: { search: 'tubo' },
      wrapper,
    });
    await waitFor(() => expect(result.current.products).toEqual(first));

    rerender({ search: 'conector' });

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        '/inventory/products?search=conector&pageSize=50&isActive=true',
      ),
    );
    expect(result.current.products).toEqual(first);
  });

  it('sends the full presentation and base-unit payload when adding an item', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'item-1' } });
    const { wrapper } = setup();
    const { result } = renderHook(() => useAddPriceListItem(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        priceListId: 'list-1',
        productId: 'p2',
        unitPrice: 20,
        purchaseUnit: 'Caja',
        conversionFactor: 4,
        minQuantity: 2,
      }),
    );

    expect(api.post).toHaveBeenCalledWith('/purchasing/price-lists/list-1/items', {
      productId: 'p2',
      unitPrice: 20,
      purchaseUnit: 'Caja',
      conversionFactor: 4,
      minQuantity: 2,
    });
  });

  it('sends the full payload when updating an inline price', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { id: 'item-1' } });
    const { wrapper } = setup();
    const { result } = renderHook(() => useUpdatePriceListItem(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        priceListId: 'list-1',
        itemId: 'item-1',
        unitPrice: 24,
        purchaseUnit: 'Caja',
        conversionFactor: 4,
        minQuantity: 1,
      }),
    );

    expect(api.patch).toHaveBeenCalledWith('/purchasing/price-lists/list-1/items/item-1', {
      unitPrice: 24,
      purchaseUnit: 'Caja',
      conversionFactor: 4,
      minQuantity: 1,
    });
  });
});
