import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { PriceListDetailView } from '@/modules/purchases/views/PriceListDetailView';

const {
  addMutateAsync,
  removeMutate,
  updateMutateAsync,
  priceList,
  items,
  revisions,
  catalogProducts,
} = vi.hoisted(() => ({
  addMutateAsync: vi.fn(),
  removeMutate: vi.fn(),
  updateMutateAsync: vi.fn(),
  priceList: {
    id: 'list-1',
    tenantId: 'tenant-1',
    name: 'Compra anual',
    type: 'purchase',
    revisionId: 'rev-2',
    revisionNumber: 2,
    itemCount: 1,
    currency: 'VED',
    vendorId: 'v1',
    vendorName: 'Proveedor 1',
    isActive: true,
    validFrom: null,
    validTo: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  items: [
    {
      id: 'item-1',
      priceListId: 'list-1',
      revisionId: 'rev-2',
      productId: 'p1',
      unitPrice: 12.5,
      purchaseUnit: 'Caja',
      conversionFactor: 5,
      minQuantity: 2,
      baseUnitCost: 2.5,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  revisions: [
    {
      revisionId: 'rev-2',
      revisionNumber: 2,
      createdAt: '2026-02-01T00:00:00.000Z',
      currency: 'USD',
      isActive: true,
      itemCount: 3,
    },
    {
      revisionId: 'rev-1',
      revisionNumber: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      currency: 'VED',
      isActive: false,
      itemCount: 1,
    },
  ],
  catalogProducts: [
    {
      id: 'p1',
      sku: 'SKU-1',
      name: 'Tubo PVC',
      averageCost: 10,
      supplierSku: 'PROV-1',
      purchaseUnit: 'Caja',
      baseUnit: 'unidad',
    },
    {
      id: 'p2',
      sku: 'SKU-2',
      name: 'Conector PVC',
      averageCost: 8,
      supplierSku: 'PROV-2',
      purchaseUnit: 'Paquete',
      baseUnit: 'unidad',
    },
    {
      id: 'p3',
      sku: 'SKU-3',
      name: 'Tornillo de otro proveedor',
      averageCost: 1,
      purchaseUnit: 'Bolsa',
      baseUnit: 'unidad',
    },
  ],
}));

vi.mock('@/modules/purchases/hooks/usePriceLists', () => ({
  usePriceList: () => ({ data: priceList, isLoading: false, refetch: vi.fn(), isFetching: false }),
  usePriceListItems: () => ({ data: items, isLoading: false }),
  usePriceListRevisions: () => ({ data: revisions, isLoading: false }),
  usePriceListCatalogProducts: () => ({
    data: { items: catalogProducts, total: catalogProducts.length },
    products: catalogProducts,
    isFetching: false,
  }),
  useAddPriceListItem: () => ({ mutateAsync: addMutateAsync, isPending: false }),
  useRemovePriceListItem: () => ({ mutate: removeMutate, isPending: false }),
  useUpdatePriceListItem: () => ({ mutateAsync: updateMutateAsync, isPending: false }),
}));

vi.mock('@/modules/purchases/hooks/useSupplierProductPrices', () => ({
  useSupplierProductPrices: () => ({
    data: [
      {
        id: 'h1',
        supplierId: 'v1',
        productId: 'p1',
        currency: 'VED',
        unitCost: 11,
        validFrom: '2026-01-01T00:00:00.000Z',
        validTo: null,
        isActive: true,
      },
      {
        id: 'h2',
        supplierId: 'v1',
        productId: 'p1',
        currency: 'USD',
        unitCost: 9,
        validFrom: '2026-02-01T00:00:00.000Z',
        validTo: null,
        isActive: true,
      },
      {
        id: 'h3',
        supplierId: 'v1',
        productId: 'p2',
        currency: 'VED',
        unitCost: 11,
        validFrom: '2026-01-01T00:00:00.000Z',
        validTo: null,
        isActive: true,
      },
      {
        id: 'h4',
        supplierId: 'v1',
        productId: 'p2',
        currency: 'USD',
        unitCost: 9,
        validFrom: '2026-02-01T00:00:00.000Z',
        validTo: null,
        isActive: true,
      },
    ],
  }),
}));

vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: (supplierId?: string) => ({
    data: supplierId ? catalogProducts.slice(0, 2) : catalogProducts,
  }),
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

function openAddItemDrawer() {
  fireEvent.click(screen.getByRole('button', { name: 'Agregar producto' }));
  return screen.getByRole('dialog', { name: 'Agregar producto' });
}

async function selectProduct(drawer: HTMLElement, optionName: RegExp | string) {
  const user = userEvent.setup();
  const combo = within(drawer).getByRole('combobox', { name: 'Producto' });
  await user.click(combo);
  await user.click(within(drawer).getByRole('option', { name: optionName }));
}

beforeEach(() => {
  useTenantStore.setState({ activeTenantId: 'tenant-1' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PriceListDetailView', () => {
  it('renders vendor, currency, items and the immutable revision history', () => {
    renderDetail();

    expect(screen.getByRole('heading', { name: 'Compra anual' })).toBeTruthy();
    expect(screen.getAllByText('Proveedor 1').length).toBeGreaterThan(0);
    expect(screen.getByText('VES')).toBeTruthy();
    expect(screen.getAllByText(/SKU-1/).length).toBeGreaterThan(0);
    expect(screen.getByText(/PROV-1/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Revisiones' })).toBeTruthy();
    expect(screen.getByText('Rev. 2')).toBeTruthy();
    expect(screen.getByText('Ítems: 3')).toBeTruthy();
  });

  it('formats list item prices with the currency symbol', () => {
    renderDetail();
    expect(screen.getByText('Bs. 12,50')).toBeTruthy();
  });

  it('shows presentation, conversion, minimum and base unit cost per row', () => {
    renderDetail();

    expect(screen.getByText('x5')).toBeTruthy();
    expect(screen.getByText('Mín. 2')).toBeTruthy();
    expect(screen.getByText('Bs. 2,50')).toBeTruthy();
  });

  it('submits the full item payload with presentation and base unit fields', async () => {
    addMutateAsync.mockResolvedValueOnce({});
    renderDetail();
    const drawer = openAddItemDrawer();

    await selectProduct(drawer, /SKU-3/);
    fireEvent.change(within(drawer).getByLabelText(/Precio unitario/), { target: { value: '20' } });
    fireEvent.change(within(drawer).getByLabelText(/Conversión a unidad base/), {
      target: { value: '4' },
    });
    fireEvent.change(within(drawer).getByLabelText(/Cantidad mínima/), { target: { value: '2' } });
    fireEvent.submit(
      within(screen.getByRole('dialog', { name: 'Agregar producto' }))
        .getByRole('button', { name: 'Agregar producto' })
        .closest('form')!,
    );

    await waitFor(() =>
      expect(addMutateAsync).toHaveBeenCalledWith({
        priceListId: 'list-1',
        productId: 'p3',
        unitPrice: 20,
        purchaseUnit: 'Bolsa',
        conversionFactor: 4,
        minQuantity: 2,
      }),
    );
  });

  it('shows all catalog products and marks supplier-linked ones but does not auto-link', async () => {
    renderDetail();
    const drawer = openAddItemDrawer();
    const user = userEvent.setup();
    const combo = within(drawer).getByRole('combobox', { name: 'Producto' });

    await user.click(combo);

    const linked = within(drawer).getByRole('option', { name: /SKU-1 · Tubo PVC/ });
    expect(within(linked).getByText('Vinculado al proveedor')).toBeTruthy();
    expect(within(drawer).getByRole('option', { name: /SKU-3/ })).toBeTruthy();
  });

  it('prefills the presentation price from the last cost in the list currency', async () => {
    renderDetail();
    const drawer = openAddItemDrawer();

    const user = userEvent.setup();
    await user.click(within(drawer).getByRole('combobox', { name: 'Producto' }));
    await user.click(within(drawer).getByRole('option', { name: /SKU-1 · Tubo PVC/ }));

    await waitFor(() =>
      expect((within(drawer).getByLabelText(/Precio unitario/) as HTMLInputElement).value).toBe(
        '11',
      ),
    );
  });

  it('shows the computed base unit cost while editing an item', async () => {
    renderDetail();
    const drawer = openAddItemDrawer();

    await selectProduct(drawer, /SKU-2/);
    fireEvent.change(within(drawer).getByLabelText(/Precio unitario/), { target: { value: '20' } });
    fireEvent.change(within(drawer).getByLabelText(/Conversión a unidad base/), {
      target: { value: '4' },
    });

    expect(within(drawer).getByText('Bs. 5,00')).toBeTruthy();
  });

  it('validates a positive conversion factor before an inline edit', async () => {
    renderDetail();
    const row = screen.getByText(/SKU-1/).closest('tr') as HTMLElement;

    fireEvent.click(within(row).getByTitle('Editar precio'));
    fireEvent.change(within(row).getByLabelText('Conversión a unidad base'), {
      target: { value: '0' },
    });
    fireEvent.click(within(row).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(within(row).getByRole('alert')).toBeTruthy());
    expect(updateMutateAsync).not.toHaveBeenCalled();
  });

  it('submits the full payload on an inline edit', async () => {
    updateMutateAsync.mockResolvedValueOnce({});
    renderDetail();
    const row = screen.getByText(/SKU-1/).closest('tr') as HTMLElement;

    fireEvent.click(within(row).getByTitle('Editar precio'));
    fireEvent.change(within(row).getByLabelText('Precio unitario'), { target: { value: '30' } });
    fireEvent.change(within(row).getByLabelText('Conversión a unidad base'), {
      target: { value: '4' },
    });
    fireEvent.change(within(row).getByLabelText('Cantidad mínima'), { target: { value: '3' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(updateMutateAsync).toHaveBeenCalledWith({
        priceListId: 'list-1',
        itemId: 'item-1',
        unitPrice: 30,
        purchaseUnit: 'Caja',
        conversionFactor: 4,
        minQuantity: 3,
      }),
    );
  });
});
