import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { useUploadBrandLogo } from '@/modules/inventory/hooks/useBrands';
import { useCreateProduct } from '@/modules/inventory/hooks/useCreateProduct';
import { useCreateWarehouse } from '@/modules/inventory/hooks/useCreateWarehouse';
import {
  useDeleteProductImage,
  useDeleteProductImageById,
  useUploadProductImage,
  useUploadProductImages,
} from '@/modules/inventory/hooks/useProductImage';
import {
  useCreateStorageLocation,
  useDeleteStorageLocation,
  useGenerateStorageLocations,
  useUpdateStorageLocation,
} from '@/modules/inventory/hooks/useStorageLocations';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({ data: { id: 'w-new' } }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
  },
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

function expectKeysInvalidated(invalidate: { mock: { calls: unknown[][] } }, keys: unknown[][]) {
  expect(invalidate.mock.calls.length).toBeGreaterThan(0);
  for (const key of keys) {
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: key }));
  }
}

const imageFile = () => new File(['img'], 'a.png', { type: 'image/png' });

beforeEach(() => {
  vi.resetAllMocks();
  useTenantStore.setState({ activeTenantId: 't-1' });
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({ data: { id: 'w-new' } });
  vi.mocked(api.patch).mockResolvedValue({ data: {} });
  vi.mocked(api.delete).mockResolvedValue({ data: {} });
});

describe('product image mutations', () => {
  it.each([
    {
      name: 'single upload',
      hook: useUploadProductImage,
      args: { id: 'p-1', file: imageFile() },
      endpoint: '/inventory/products/p-1/image',
    },
    {
      name: 'batch upload',
      hook: useUploadProductImages,
      args: { id: 'p-1', files: [imageFile()] },
      endpoint: '/inventory/products/p-1/images',
    },
    {
      name: 'legacy delete',
      hook: useDeleteProductImage,
      args: 'p-1',
    },
    {
      name: 'delete by id',
      hook: useDeleteProductImageById,
      args: { id: 'p-1', fileId: 'img-1' },
    },
  ])('$hook invalidates every product-facing key after $name', async ({ hook, args }) => {
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const setQueryData = vi.spyOn(client, 'setQueryData');
    const { result } = renderHook(() => hook(), { wrapper });

    await act(() => result.current.mutateAsync(args as never));

    expectKeysInvalidated(invalidate, [
      ['product-images', 'p-1', 't-1'],
      ['product', 'p-1', 't-1'],
      ['inventory', 'products', 'all'],
      ['inventory', 'list'],
    ]);
    expect(setQueryData).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'single upload', hook: useUploadProductImage, args: { id: 'p-1', file: imageFile() } },
    {
      name: 'batch upload',
      hook: useUploadProductImages,
      args: { id: 'p-1', files: [imageFile()] },
    },
  ])('lets axios set the multipart boundary for $name', async ({ hook, args }) => {
    const { wrapper } = setup();
    const { result } = renderHook(() => hook(), { wrapper });

    await act(() => result.current.mutateAsync(args as never));

    expect(api.post).toHaveBeenCalledWith(
      expect.stringContaining('/inventory/products/p-1/image'),
      expect.any(FormData),
    );
    const call = vi.mocked(api.post).mock.calls[0];
    expect(call).toHaveLength(2);
  });

  it('lets axios set the multipart boundary for brand logos', async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useUploadBrandLogo(), { wrapper });

    await act(() => result.current.mutateAsync({ id: 'b-1', file: imageFile() }));

    expect(api.post).toHaveBeenCalledWith('/inventory/brands/b-1/logo', expect.any(FormData));
    expect(vi.mocked(api.post).mock.calls[0]).toHaveLength(2);
  });
});

describe('creation mutations', () => {
  it('invalidates all inventory and product query variants after creating a product', async () => {
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useCreateProduct(), { wrapper });

    await act(() => result.current.mutateAsync({ sku: 'SKU-1', name: 'Producto' } as never));

    expect(invalidate).toHaveBeenCalled();
    expectKeysInvalidated(invalidate, [['inventory'], ['product']]);
  });

  it('invalidates warehouse summaries, balances and inventory after creating a warehouse', async () => {
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useCreateWarehouse(), { wrapper });

    await act(() => result.current.mutateAsync({ name: 'Principal' }));

    expect(invalidate).toHaveBeenCalled();
    expectKeysInvalidated(invalidate, [
      ['warehouses', 't-1'],
      ['branches', 't-1'],
      ['warehouses', 't-1', 'summary', 'w-new'],
      ['stock-balances', 't-1'],
      ['inventory'],
    ]);
  });
});

describe('storage location mutations', () => {
  it.each([
    {
      name: 'create',
      hook: useCreateStorageLocation,
      args: { type: 'AISLE' as const, code: 'A' },
    },
    {
      name: 'generate',
      hook: useGenerateStorageLocations,
      args: { aisles: 1, shelves: 1, levels: 1, bins: 1 },
    },
    {
      name: 'update',
      hook: useUpdateStorageLocation,
      args: { id: 'loc-1', data: { name: 'A1' } },
    },
    { name: 'delete', hook: useDeleteStorageLocation, args: 'loc-1' },
  ])('invalidates the directory and its warehouse after $name', async ({ hook, args }) => {
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => hook('w-1'), { wrapper });

    await act(() => result.current.mutateAsync(args as never));

    expect(invalidate).toHaveBeenCalled();
    expectKeysInvalidated(invalidate, [
      ['warehouses', 't-1', 'locations', 'w-1'],
      ['warehouses', 't-1'],
      ['warehouses', 't-1', 'summary', 'w-1'],
    ]);
  });
});
