import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { PurchaseOrderFormView } from '@/modules/purchases/views/PurchaseOrderFormView';
import api from '@/shared/lib/api/client';

const vendors = vi.hoisted(() => [
  {
    id: 'v1',
    legalName: 'Distribuidor Andino',
    taxId: 'J-111',
    deliveryDays: 5,
    categoryIds: ['cat-1'],
  },
  {
    id: 'v2',
    legalName: 'Importadora Caribe',
    taxId: 'J-222',
    deliveryDays: null,
    categoryIds: [],
  },
  {
    id: 'v3',
    legalName: 'Proveedor Dolar',
    taxId: 'J-444',
    deliveryDays: 2,
    categoryIds: ['cat-1'],
    defaultCurrency: 'USD',
    taxRegime: 'PUBLIC',
  },
]);
const products = vi.hoisted(() => [
  {
    id: 'p1',
    sku: 'PVC-001',
    name: 'Tubo PVC',
    category: 'Fontanería',
    stock: 4,
    unitPrice: 12,
    averageCost: 7.5,
    supplierUnitCost: 7.5,
    taxRate: 16,
    baseUnit: 'unidad',
    supplierId: 'v1',
    primarySupplierId: 'v1',
  },
  {
    id: 'p2',
    sku: 'MANG-01',
    name: 'Manguera por metro',
    category: 'Fontanería',
    stock: 10,
    unitPrice: 2,
    averageCost: 1,
    supplierUnitCost: 1,
    taxRate: 16,
    baseUnit: 'metro',
    supplierId: 'v1',
    primarySupplierId: 'v1',
  },
]);
const taxes = vi.hoisted(() => [
  { id: 'tax-1', name: 'IVA 16%', rate: 16, type: 'percentage', country: 'VE', isActive: true },
  { id: 'tax-2', name: 'IGTF 3%', rate: 3, type: 'percentage', country: 'VE', isActive: true },
]);
const useInventoryProducts = vi.hoisted(() => vi.fn());

function dateIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderForm(route = '/purchasing/new') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter initialEntries={[route]}>
      <QueryClientProvider client={client}>
        <PurchaseOrderFormView />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const vendorSearch = () => screen.getByPlaceholderText('Buscar proveedor...') as HTMLInputElement;
const productSearch = () =>
  screen.getByPlaceholderText('Buscar producto (SKU o nombre)...') as HTMLInputElement;
const deepLinkRoute =
  '/purchasing/new?sku=PVC-001&supplierId=v1&productId=p1&warehouseId=wh-1&quantity=3';

async function goToProducts() {
  const continueButton = screen.queryByRole('button', { name: 'Continuar a productos' });
  if (continueButton) fireEvent.click(continueButton);
  await screen.findByPlaceholderText('Buscar producto (SKU o nombre)...');
}

async function waitForSelectedSupplier() {
  await waitFor(() => {
    const supplier = document.querySelector('dl dd');
    expect(supplier).not.toBeNull();
    expect(supplier?.textContent).not.toBe('—');
  });
}

async function confirmCreateOrder() {
  await goToProducts();
  await waitForSelectedSupplier();
  fireEvent.click(screen.getByRole('button', { name: 'Crear', exact: true }));
  const dialog = await screen.findByRole('dialog', { name: 'Crear orden de compra' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Crear orden' }));
}

beforeEach(() => {
  useInventoryProducts.mockReturnValue({ data: products });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useTenantStore.setState({ activeTenantId: null });
});

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url === '/client-vendor/vendors') return Promise.resolve({ data: vendors });
      if (url === '/tenants/tenant-a') return Promise.resolve({ data: { baseCurrency: 'VED' } });
      if (url === '/localization/pricing-currency') {
        return Promise.resolve({
          data: { baseCurrency: 'VES', currency: 'USD', source: 'tenant' },
        });
      }
      if (url === '/localization/taxes') return Promise.resolve({ data: taxes });
      if (url === '/inventory/reorder-points/low-stock') {
        return Promise.resolve({
          data: [{ productId: 'p2', warehouseId: 'wh-1', currentQuantity: 1, minQuantity: 5 }],
        });
      }
      return Promise.resolve({ data: [] });
    }),
    post: vi.fn().mockResolvedValue({ data: { id: 'order-1' } }),
  },
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts,
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [{ id: 'wh-1', name: 'Central' }] }),
  useDefaultWarehouse: () => ({ data: { id: 'wh-1', name: 'Central' } }),
}));
vi.mock('@/shared/hooks/useCategories', () => ({
  useCategories: () => ({ data: [{ id: 'cat-1', name: 'Fontanería' }] }),
}));

describe('PurchaseOrderFormView deep link consumer', () => {
  it('opens the products step when a product is supplied in the deep link', async () => {
    renderForm(deepLinkRoute);

    expect(await screen.findByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Productos y totales/ }).getAttribute('aria-current'),
    ).toBe('step');
    await waitForSelectedSupplier();
  });

  it('prefills the supplier, product reference and one editable line from all five params', async () => {
    renderForm(deepLinkRoute);

    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await waitForSelectedSupplier();
    expect(screen.getByText('Distribuidor Andino', { selector: 'dd' })).toBeTruthy();
    expect(productSearch().value).toBe('PVC-001');
    expect(screen.getByText(dateIn(5))).toBeTruthy();
    expect(screen.getByText('Proveedores sugeridos para esta categoría')).toBeTruthy();
    expect(((await screen.findByLabelText('Almacén 1')) as HTMLSelectElement).value).toBe('wh-1');
    expect((screen.getByLabelText('Cantidad 1') as HTMLInputElement).value).toBe('3');
    expect((screen.getByLabelText('Costo unit. 1') as HTMLInputElement).value).toBe('7.5');
    expect(screen.getAllByText('US$ 22.50').length).toBeGreaterThan(0);
    expect((screen.getByLabelText('Impuesto % 1') as HTMLInputElement).value).toBe('16');
    expect(useInventoryProducts).toHaveBeenCalledWith('v1');
  });

  it('uses whole units for discrete products and decimals for measure-based products', async () => {
    renderForm();

    await goToProducts();
    fireEvent.click(await screen.findByRole('button', { name: /PVC-001/ }));
    expect(screen.getByLabelText('Cantidad 1')).toHaveAttribute('step', '1');

    fireEvent.click(await screen.findByRole('button', { name: /MANG-01/ }));
    expect(screen.getByLabelText('Cantidad 2')).toHaveAttribute('step', '0.0001');
  });

  it('submits lines with supplier-specific cost, tax and derived totals', async () => {
    renderForm(deepLinkRoute);

    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await confirmCreateOrder();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(
      '/purchasing/orders',
      expect.objectContaining({
        vendorId: 'v1',
        subtotal: 22.5,
        taxAmount: 3.6,
        total: 26.1,
        lines: [
          {
            productId: 'p1',
            warehouseId: 'wh-1',
            quantity: 3,
            unitCost: 7.5,
            taxRate: 16,
            discountRate: 0,
            description: 'Tubo PVC',
            unitOfMeasure: 'unidad',
            conversionFactor: 1,
            priceSource: 'MANUAL',
          },
        ],
      }),
    );
  });

  it('shows a receipt-style summary in the confirmation modal', async () => {
    renderForm(deepLinkRoute);
    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await waitForSelectedSupplier();

    fireEvent.click(screen.getByRole('button', { name: 'Crear', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Crear orden de compra' });

    expect(within(dialog).getByText('Distribuidor Andino')).toBeTruthy();
    expect(within(dialog).getByText(dateIn(5))).toBeTruthy();
    expect(within(dialog).getByText(/Tubo PVC/)).toBeTruthy();
    expect(within(dialog).getByText(/Cantidad: 3/)).toBeTruthy();
    expect(within(dialog).getByText('Total línea')).toBeTruthy();
    expect(within(dialog).getAllByText('US$ 22.50')).toHaveLength(2);
    expect(within(dialog).getByText('US$ 26.10')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear orden' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
  });

  it('blocks fractional quantities for products measured in whole units', async () => {
    renderForm(deepLinkRoute);
    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await waitForSelectedSupplier();

    fireEvent.change(screen.getByLabelText('Cantidad 1'), { target: { value: '1.5' } });
    await confirmCreateOrder();

    await waitFor(() => expect(screen.getByText(/número entero/)).toBeTruthy());
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends the reference currency when no vendor currency is set', async () => {
    useTenantStore.setState({ activeTenantId: 'tenant-a' });
    renderForm(deepLinkRoute);

    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await confirmCreateOrder();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({ currency: 'USD' });
  });

  it('uses the selected vendor currency in the form and the submitted order', async () => {
    renderForm();
    fireEvent.change(vendorSearch(), { target: { value: 'Proveedor Dolar' } });
    fireEvent.click(await screen.findByRole('button', { name: /Proveedor Dolar/ }));

    await goToProducts();
    await waitFor(() => expect(screen.getAllByText('USD').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/Costo proveedor US\$ 7\.50/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Impuestos'), { target: { value: '16' } });
    await confirmCreateOrder();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({
      currency: 'USD',
      total: 116,
      supplierTaxRegime: 'PUBLIC',
    });
  });

  it('keeps the section order stable when a product is added', async () => {
    renderForm();

    await goToProducts();
    await screen.findByRole('heading', { name: 'Catálogo de productos' });
    const sectionOrder = () =>
      Array.from(document.querySelectorAll('h2')).map((heading) => heading.textContent?.trim());
    const before = sectionOrder();

    fireEvent.click(await screen.findByRole('button', { name: /PVC-001/ }));

    expect(screen.getByLabelText('Cantidad 1')).toBeTruthy();
    const after = sectionOrder();
    expect(before.indexOf('Catálogo de productos')).toBeLessThan(
      before.indexOf('Totales de la orden'),
    );
    expect(after.indexOf('Catálogo de productos')).toBeLessThan(
      after.indexOf('Totales de la orden'),
    );
  });

  it('does not add the same product twice', async () => {
    renderForm();

    await goToProducts();
    const result = () => screen.getByRole('button', { name: /PVC-001/ }) as HTMLButtonElement;
    fireEvent.click(await screen.findByRole('button', { name: /PVC-001/ }));

    expect(result().disabled).toBe(true);
    expect(screen.getByLabelText('Cantidad 1')).toBeTruthy();
    expect(screen.queryByLabelText('Cantidad 2')).toBeNull();
  });

  it('merges duplicate SKUs from a bulk draft with visible feedback', async () => {
    const items = [
      { productId: 'p1', quantity: 2, warehouseId: 'wh-1' },
      { productId: 'p1', quantity: 3, warehouseId: 'wh-1' },
    ];
    renderForm(
      `/purchasing/new?supplierId=v1&warehouseId=wh-1&items=${encodeURIComponent(JSON.stringify(items))}`,
    );

    await waitFor(() => expect(screen.getByLabelText('Cantidad 1')).toBeTruthy());
    expect(screen.getByRole('status')).toHaveTextContent(
      'El SKU PVC-001 ya estaba en la orden; se sumó la cantidad.',
    );
    expect((screen.getByLabelText('Cantidad 1') as HTMLInputElement).value).toBe('5');
    expect(screen.queryByLabelText('Cantidad 2')).toBeNull();
  });

  it('derives discounted subtotals and taxes from editable lines', async () => {
    renderForm(deepLinkRoute);

    await goToProducts();
    await waitFor(() => expect(screen.getByLabelText('Descuento % 1')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Descuento % 1'), { target: { value: '10' } });

    expect(screen.getAllByText('US$ 20.25').length).toBeGreaterThan(0);
    expect(screen.getAllByText('US$ 3.24').length).toBeGreaterThan(0);
    expect(screen.getAllByText('US$ 23.49').length).toBeGreaterThan(0);
  });

  it('restores the full catalog when the selected vendor is cleared', async () => {
    renderForm(deepLinkRoute);

    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await waitForSelectedSupplier();
    fireEvent.click(screen.getByRole('button', { name: 'Editar datos de la orden' }));
    fireEvent.change(vendorSearch(), { target: { value: '' } });

    await waitFor(() => expect(useInventoryProducts).toHaveBeenCalledWith(undefined));
    await goToProducts();
    expect(await screen.findByRole('button', { name: /MANG-01/ })).toBeTruthy();
  });

  it('keeps the selected product line when choosing a suggested vendor and hides that vendor', async () => {
    renderForm();

    await goToProducts();
    fireEvent.click(await screen.findByRole('button', { name: /PVC-001/ }));
    expect((screen.getByLabelText('Cantidad 1') as HTMLInputElement).value).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: /Distribuidor Andino/ }));

    await waitFor(() => expect(useInventoryProducts).toHaveBeenCalledWith('v1'));
    expect((screen.getByLabelText('Cantidad 1') as HTMLInputElement).value).toBe('1');
    expect(screen.queryByRole('button', { name: /Distribuidor Andino/ })).toBeNull();
  });

  it('opens the full suggested vendor list from the banner', async () => {
    renderForm();

    await goToProducts();
    fireEvent.click(await screen.findByRole('button', { name: /PVC-001/ }));
    expect(screen.getByText('Proveedores para Tubo PVC')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Proveedores sugeridos para esta categoría',
    });
    expect(within(dialog).getByText('Proveedores para Tubo PVC')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Distribuidor Andino' }));

    await waitFor(() => expect(useInventoryProducts).toHaveBeenCalledWith('v1'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ignores unknown supplier and sku values without breaking the form', async () => {
    renderForm(
      '/purchasing/new?sku=MISSING&supplierId=missing&productId=missing&warehouseId=wh-1&quantity=0',
    );

    await waitFor(() => expect(screen.getByPlaceholderText('Buscar proveedor...')).toBeTruthy());
    expect(vendorSearch().value).toBe('');
    expect(screen.queryByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeNull();
    expect(screen.queryByLabelText('Cantidad 1')).toBeNull();
    expect(screen.queryByText('Proveedores sugeridos para esta categoría')).toBeNull();
  });

  it('leaves an empty form when there are no query params', () => {
    renderForm();

    expect(vendorSearch().value).toBe('');
    expect(screen.queryByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeNull();
    expect(useInventoryProducts).toHaveBeenCalledWith(undefined);
  });

  it('prefills every line from a bulk replenishment draft', async () => {
    const items = [
      { productId: 'p1', quantity: 4, warehouseId: 'wh-1' },
      { productId: 'p2', quantity: 2, warehouseId: 'wh-1' },
    ];
    renderForm(
      `/purchasing/new?supplierId=v1&warehouseId=wh-1&sku=PVC-001&items=${encodeURIComponent(JSON.stringify(items))}`,
    );

    await screen.findByRole('button', { name: 'Editar datos de la orden' });
    await waitForSelectedSupplier();
    expect(((await screen.findByLabelText('Cantidad 2')) as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText('Cantidad 1') as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText('Almacén 1') as HTMLSelectElement).value).toBe('wh-1');
    expect((screen.getByLabelText('Almacén 2') as HTMLSelectElement).value).toBe('wh-1');

    await confirmCreateOrder();
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({
      vendorId: 'v1',
      lines: [
        expect.objectContaining({ productId: 'p1', quantity: 4, warehouseId: 'wh-1' }),
        expect.objectContaining({ productId: 'p2', quantity: 2, warehouseId: 'wh-1' }),
      ],
    });
  });

  it('submits explicit withholding taxes configured on a line', async () => {
    renderForm(deepLinkRoute);
    await goToProducts();
    await waitFor(() => expect(screen.getByLabelText('Impuesto % 1')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Configurar impuestos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Impuestos y retenciones de la línea',
    });
    expect(within(dialog).getByText(/IVA 16%/)).toBeTruthy();
    fireEvent.click(within(dialog).getByLabelText('Es retención'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar impuestos' }));

    await confirmCreateOrder();
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as {
      lines: Array<{ taxRate: number; taxes?: Array<Record<string, unknown>> }>;
    };
    expect(payload.lines[0].taxRate).toBe(0);
    expect(payload.lines[0].taxes).toEqual([
      expect.objectContaining({
        taxType: 'RETE_IVA',
        percentage: 16,
        isWithholding: true,
        base: 'IVA',
      }),
    ]);
  });

  it('submits canonical IVA taxRate even when IGTF is also configured', async () => {
    renderForm(deepLinkRoute);
    await goToProducts();
    await waitFor(() => expect(screen.getByLabelText('Impuesto % 1')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Configurar impuestos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Impuestos y retenciones de la línea',
    });
    const igftCheckbox = within(dialog)
      .getByText(/IGTF 3%/)
      .closest('label')
      ?.querySelector('input');
    expect(igftCheckbox).toBeTruthy();
    fireEvent.click(igftCheckbox!);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar impuestos' }));

    expect(screen.getByText(/IGTF US\$ 0\.68/)).toBeTruthy();

    await confirmCreateOrder();
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as {
      lines: Array<{ taxRate: number; taxes?: Array<Record<string, unknown>> }>;
    };
    expect(payload.lines[0].taxRate).toBe(16);
    expect(payload.lines[0].taxes).toEqual([
      expect.objectContaining({ taxType: 'IVA_DEBIT', percentage: 16, isWithholding: false }),
      expect.objectContaining({ percentage: 3, isWithholding: false }),
    ]);
  });

  it('lets the user override the order currency from the header', async () => {
    renderForm();
    fireEvent.change(vendorSearch(), { target: { value: 'Distribuidor Andino' } });
    fireEvent.click(await screen.findByRole('button', { name: /Distribuidor Andino/ }));
    fireEvent.change(screen.getByLabelText('Moneda'), { target: { value: 'EUR' } });
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Impuestos'), { target: { value: '16' } });

    await confirmCreateOrder();

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({ currency: 'EUR', total: 116 });
  });

  it('filters the catalog to products with low stock', async () => {
    useTenantStore.setState({ activeTenantId: 'tenant-a' });
    renderForm();

    await goToProducts();
    await screen.findByRole('button', { name: /PVC-001/ });
    fireEvent.click(screen.getByLabelText('Solo stock bajo'));

    expect(await screen.findByRole('button', { name: /MANG-01/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /PVC-001/ })).toBeNull();
  });
});
