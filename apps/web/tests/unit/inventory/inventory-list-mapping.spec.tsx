import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { useInventoryList, useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { useInventoryStore } from '@/modules/inventory/store/inventory-store';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({ default: { get: vi.fn() } }));

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

const serverProduct = {
  id: 'p1',
  sku: 'INS-1',
  name: 'Insumo',
  costPrice: 7,
  baseUnit: 'metro',
  purchaseUnit: 'rollo',
  conversionFactor: 10,
  inputBehavior: 'SOLO_CONSUMO',
  minStock: 1,
  maxStock: 9,
  reorderPoint: 2,
  isActive: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  useTenantStore.getState().setActiveTenant('tenant-1');
  useInventoryStore.setState({ categoryFilter: '', brandFilter: '', statusFilter: 'all' });
});

describe('inventory product mapping', () => {
  it('maps unit and input behavior fields in the paginated list', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { items: [serverProduct], total: 1 } });
    const { wrapper } = setup();

    const { result } = renderHook(() => useInventoryList(), { wrapper });

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]).toMatchObject({
      baseUnit: 'metro',
      purchaseUnit: 'rollo',
      conversionFactor: 10,
      inputBehavior: 'SOLO_CONSUMO',
      averageCost: 7,
    });
  });

  it('sends category, brand and status filters to the product list endpoint', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { items: [], total: 0 } });
    useInventoryStore.setState({
      categoryFilter: 'cat-1',
      brandFilter: 'brand-1',
      statusFilter: 'inactive',
    });
    const { wrapper } = setup();

    const { result } = renderHook(() => useInventoryList(), { wrapper });

    await waitFor(() => expect(api.get).toHaveBeenCalled());
    const url = vi.mocked(api.get).mock.calls[0][0] as string;
    expect(url).toContain('categoryId=cat-1');
    expect(url).toContain('brandId=brand-1');
    expect(url).toContain('isActive=false');
    expect(result.current.total).toBe(0);
  });

  it('maps the same fields in the shared catalog hook', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { items: [serverProduct], total: 1 } });
    const { wrapper } = setup();

    const { result } = renderHook(() => useInventoryProducts(), { wrapper });

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(result.current.data?.[0]).toMatchObject({
      baseUnit: 'metro',
      purchaseUnit: 'rollo',
      conversionFactor: 10,
      inputBehavior: 'SOLO_CONSUMO',
      averageCost: 7,
    });
  });
});
