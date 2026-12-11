import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { ProductSuppliersSection } from '@/modules/inventory/components/ProductSuppliersSection';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
vi.mock('@/core/services/toast-service', () => ({
  toastService: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/core/components/Modal', () => ({
  Modal: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
}));

const linkedSupplier = {
  id: 'link-1',
  productId: 'p-1',
  supplierId: 'sup-1',
  supplierSku: 'REF-1',
  leadTimeDays: 3,
  isPrimary: false,
  isActive: true,
  priority: 1,
  supplierName: 'Ferretería Central',
};

const activePriceLists = [
  {
    id: 'list-1',
    tenantId: 'tenant-1',
    name: 'Lista anual',
    currency: 'USD',
    vendorId: 'sup-1',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    items: [
      {
        id: 'item-1',
        priceListId: 'list-1',
        productId: 'p-1',
        unitPrice: 10,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  },
];

const priceHistory = [
  {
    id: 'h-1',
    supplierId: 'sup-1',
    productId: 'p-1',
    unitCost: 11,
    validFrom: '2026-01-01T00:00:00.000Z',
    isActive: true,
  },
];

function mockGet(links: unknown) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    let data: unknown = links;
    if (url === '/localization/pricing-currency') {
      data = { baseCurrency: 'VES', currency: 'USD', source: 'tenant' };
    } else if (url.startsWith('/purchasing/price-lists')) {
      data = activePriceLists;
    } else if (url.startsWith('/purchasing/supplier-product-prices')) {
      data = priceHistory;
    }
    return Promise.resolve({ data });
  });
}

function renderSection(canEdit = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProductSuppliersSection
          productId="p-1"
          supplierOptions={[
            { id: 'sup-1', name: 'Ferretería Central' },
            { id: 'sup-2', name: 'Distribuidora Sur' },
          ]}
          canEdit={canEdit}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  useTenantStore.setState({ activeTenantId: 'tenant-1' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mockGet([linkedSupplier]);
  vi.mocked(api.post).mockResolvedValue({ data: linkedSupplier });
  vi.mocked(api.patch).mockResolvedValue({ data: [linkedSupplier] });
  vi.mocked(api.delete).mockResolvedValue({ data: {} });
});

describe('ProductSuppliersSection', () => {
  it('lists commercial terms and promotes a supplier to primary', async () => {
    mockGet([linkedSupplier]);
    renderSection();

    expect(await screen.findByText('Ferretería Central')).toBeTruthy();
    expect(screen.getByText('REF-1')).toBeTruthy();
    expect(screen.getByText('3 d')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Hacer principal' }));

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/inventory/products/p-1/suppliers/sup-1/primary'),
    );
  });

  it('reads the agreed price from the active list and the last cost from history', async () => {
    mockGet([linkedSupplier]);
    renderSection();

    expect(await screen.findByText('US$ 10.00')).toBeTruthy();
    expect(screen.getByText('US$ 11.00')).toBeTruthy();
    expect(screen.queryByLabelText('Costo de compra')).toBeNull();
  });

  it('creates a product-supplier relationship without editable prices', async () => {
    mockGet([]);
    renderSection();

    fireEvent.click(await screen.findByRole('button', { name: '+ Agregar proveedor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar proveedor' });
    fireEvent.change(screen.getByRole('combobox', { name: /^Proveedor/ }), {
      target: { value: 'sup-2' },
    });
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), {
      target: { value: 'DS-900' },
    });
    fireEvent.change(screen.getByLabelText('Días de entrega'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/inventory/products/p-1/suppliers',
        expect.objectContaining({
          supplierId: 'sup-2',
          supplierSku: 'DS-900',
          leadTimeDays: 4,
          isPrimary: false,
          isActive: true,
        }),
      ),
    );
    expect(dialog).toBeTruthy();
  });

  it('hides write actions from readers', async () => {
    mockGet([linkedSupplier]);
    renderSection(false);
    await screen.findByText('Ferretería Central');
    expect(screen.queryByRole('button', { name: '+ Agregar proveedor' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });
});
