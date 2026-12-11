import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '@/shared/lib/api/client';
import { PurchaseOrderFormView } from '@/modules/purchases/views/PurchaseOrderFormView';

const vendors = vi.hoisted(() => [
  {
    id: 'v1',
    legalName: 'Distribuidor Andino',
    taxId: 'J-111',
    deliveryDays: 5,
    fiscalCondition: 'Contribuyente especial',
  },
  { id: 'v2', legalName: 'Importadora Caribe', taxId: 'J-222', deliveryDays: null },
  { id: 'v3', legalName: 'Insumos Rios', taxId: 'J-333', deliveryDays: 3 },
  {
    id: 'v4',
    legalName: 'Proveedor COP',
    taxId: 'J-444',
    deliveryDays: null,
    defaultCurrency: 'COP',
  },
]);
const tenantCurrencies = vi.hoisted(() => [] as any[]);
const products = vi.hoisted(() => [] as any[]);
const resolvedPrices = vi.hoisted(() => [] as any[]);

vi.mock('@/modules/purchases/hooks/usePriceLists', () => ({
  useResolveSupplierPrices: () => ({ data: resolvedPrices }),
}));
vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url === '/client-vendor/vendors') return Promise.resolve({ data: vendors });
      if (url === '/localization/currencies') return Promise.resolve({ data: tenantCurrencies });
      if (url === '/localization/pricing-currency') {
        return Promise.resolve({
          data: { baseCurrency: 'VES', currency: 'USD', source: 'tenant' },
        });
      }
      return Promise.resolve({ data: [] });
    }),
    post: vi.fn().mockResolvedValue({ data: { id: 'order-1' } }),
  },
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({ data: products }),
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({ data: [{ id: 'wh-1', name: 'Central' }] }),
  useDefaultWarehouse: () => ({ data: { id: 'wh-1', name: 'Central' } }),
}));

function dateIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderForm() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PurchaseOrderFormView />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return document.querySelector('input[type="date"]') as HTMLInputElement;
}

async function goToProducts() {
  const continueButton = screen.queryByRole('button', { name: 'Continuar a productos' });
  if (continueButton) fireEvent.click(continueButton);
  await screen.findByPlaceholderText('Buscar producto (SKU o nombre)...');
}

async function selectVendor(name: string) {
  fireEvent.change(screen.getByPlaceholderText('Buscar proveedor...'), { target: { value: name } });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(name) }, { timeout: 5000 }));
}

async function openCreateModal() {
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
  return screen.findByRole('dialog', { name: 'Crear orden de compra' });
}

async function confirmCreateOrder() {
  await openCreateModal();
  fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  tenantCurrencies.length = 0;
  products.length = 0;
  resolvedPrices.length = 0;
});

describe('PurchaseOrderFormView expected date prefill from vendor delivery days', () => {
  it('renders the order form copy from the catalog', async () => {
    renderForm();

    expect(screen.getByRole('heading', { name: 'Nueva orden' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Proveedor y fecha esperada' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar proveedor...')).toBeTruthy();
    const orderHeader = screen.getByRole('heading', { name: 'Nueva orden' }).closest('div.sticky');
    expect(
      orderHeader?.contains(
        screen.getByRole('navigation', { name: 'Pasos de la orden de compra' }),
      ),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: /Proveedor y condiciones/ }).getAttribute('aria-current'),
    ).toBe('step');
    expect(screen.queryByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar a productos' }));
    expect(await screen.findByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /Productos y totales/ }).getAttribute('aria-current'),
    ).toBe('step');
    expect(screen.getByText('Buscar producto')).toBeTruthy();
    expect(
      screen.getByText('Agrega productos, ajusta las líneas y revisa los totales.'),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain('purchasing.');
  });

  it('keeps the empty cart, totals, and order actions together', async () => {
    renderForm();
    await goToProducts();

    const catalog = screen.getByRole('heading', { name: 'Catálogo de productos' });
    const cart = screen.getByRole('region', { name: 'Productos en la orden' });
    const totals = within(cart).getByRole('region', { name: 'Totales de la orden' });

    expect(
      screen.getByText('El carrito está vacío. Agrega un producto del catálogo para empezar.'),
    ).toBeTruthy();
    expect(catalog.compareDocumentPosition(cart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(totals).toBeTruthy();
    expect(within(cart).getByRole('button', { name: 'Guardar borrador' })).toBeTruthy();
    expect(within(cart).getByRole('button', { name: 'Crear' })).toBeTruthy();
  });

  it('keeps supplier details when moving between steps', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    const expectedDate = document.querySelector('input[type="date"]') as HTMLInputElement;
    const savedDate = expectedDate.value;

    fireEvent.click(screen.getByRole('button', { name: 'Continuar a productos' }));
    expect(screen.getByText('Distribuidor Andino')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a proveedor' }));

    expect((screen.getByPlaceholderText('Buscar proveedor...') as HTMLInputElement).value).toBe(
      'Distribuidor Andino',
    );
    expect((document.querySelector('input[type="date"]') as HTMLInputElement).value).toBe(
      savedDate,
    );
  });

  it('shows the supplier fiscal condition and keeps notes collapsible', () => {
    renderForm();
    expect(screen.getByLabelText('Condición fiscal')).toBeTruthy();

    const details = screen.getByText('Notas adicionales').closest('details');
    expect(details?.open).toBe(false);

    fireEvent.click(screen.getByText('Notas adicionales'));

    expect(details?.open).toBe(true);
  });

  it('prefills the supplier fiscal condition from the vendor master', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');

    expect((screen.getByLabelText('Condición fiscal') as HTMLInputElement).value).toBe(
      'Contribuyente especial',
    );
  });

  it('offers the accepted supplier payment currencies including the tenant base currency', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');

    expect(await screen.findByText('Pago al proveedor')).toBeTruthy();
    const orderCurrency = screen.getByRole('checkbox', { name: /USD/ }) as HTMLInputElement;
    const baseCurrency = screen.getByRole('checkbox', { name: /VES/ }) as HTMLInputElement;
    expect(orderCurrency.checked).toBe(true);
    expect(orderCurrency.disabled).toBe(true);
    expect(baseCurrency.checked).toBe(false);
  });

  it('shows catalog costs and prices with the pricing currency symbol', async () => {
    products.push({
      id: 'p1',
      sku: 'BTI-BRK-1P-20A',
      name: 'Breaker Termomagnético',
      stock: 70,
      supplierUnitCost: 5.1,
      averageCost: 5.1,
      unitPrice: 8.5,
      baseUnit: 'unidad',
      taxRate: 16,
    });
    renderForm();
    await goToProducts();
    expect(
      await screen.findByText(/Costo proveedor US\$ 5\.10 · Precio venta US\$ 8\.50/),
    ).toBeTruthy();
  });

  it('shows currency symbols in the order totals', async () => {
    resolvedPrices.push({
      productId: 'p1',
      unitPrice: 5.1,
      purchaseUnit: 'unidad',
      conversionFactor: 1,
      revisionId: 'rev-1',
      priceListId: 'list-1',
    });
    products.push({
      id: 'p1',
      sku: 'BTI-BRK-1P-20A',
      name: 'Breaker Termomagnético',
      stock: 70,
      supplierUnitCost: 5.1,
      averageCost: 5.1,
      unitPrice: 8.5,
      baseUnit: 'unidad',
      taxRate: 16,
    });
    renderForm();
    await goToProducts();
    fireEvent.click(await screen.findByRole('button', { name: /BTI-BRK-1P-20A/ }));

    const totals = screen.getByRole('region', { name: 'Totales de la orden' });
    expect(within(totals).getByText('US$ 5.10')).toBeTruthy();
    expect(within(totals).getByText('US$ 0.82')).toBeTruthy();
    expect(within(totals).getByText('US$ 5.92')).toBeTruthy();
  });

  it('uses the resolved supplier price for the purchase unit and keeps its conversion factor', async () => {
    resolvedPrices.push({
      productId: 'p1',
      unitPrice: 20,
      baseUnitCost: 2,
      purchaseUnit: 'Caja',
      conversionFactor: 10,
      revisionId: 'rev-1',
      priceListId: 'list-1',
    });
    products.push({
      id: 'p1',
      sku: 'BTI-BRK-1P-20A',
      name: 'Breaker Termomagnético',
      stock: 70,
      supplierUnitCost: 5.1,
      averageCost: 5.1,
      unitPrice: 8.5,
      baseUnit: 'unidad',
      taxRate: 0,
    });
    renderForm();
    await goToProducts();
    fireEvent.click(await screen.findByRole('button', { name: /BTI-BRK-1P-20A/ }));

    const cart = screen.getByRole('region', { name: 'Productos en la orden' });
    expect(within(cart).getByText('Caja')).toBeTruthy();
    expect(within(cart).getByTitle('1 Caja = 10 unidad')).toBeTruthy();
    const totals = within(cart).getByRole('region', { name: 'Totales de la orden' });
    expect(within(totals).getAllByText('US$ 20.00').length).toBeGreaterThan(0);
  });

  it('prefills expected date as today + vendor delivery days and shows the suggestion hint', async () => {
    const dateInput = renderForm();
    await selectVendor('Distribuidor Andino');
    expect(dateInput.value).toBe(dateIn(5));
    expect(screen.getByText(/Sugerido según los 5 días de entrega del proveedor/)).toBeTruthy();
  });

  it('keeps a manual edit when switching vendors (delay scenario)', async () => {
    const dateInput = renderForm();
    await selectVendor('Distribuidor Andino');
    fireEvent.change(dateInput, { target: { value: '2030-01-15' } });
    await selectVendor('Insumos Rios');
    expect(dateInput.value).toBe('2030-01-15');
    expect(screen.queryByText(/Sugerido según/)).toBeNull();
  });

  it('recomputes the suggestion when switching vendors before any manual edit', async () => {
    const dateInput = renderForm();
    await selectVendor('Distribuidor Andino');
    expect(dateInput.value).toBe(dateIn(5));
    await selectVendor('Insumos Rios');
    expect(dateInput.value).toBe(dateIn(3));
  });

  it('leaves the expected date untouched when the vendor has no delivery days', async () => {
    const dateInput = renderForm();
    await selectVendor('Importadora Caribe');
    expect(dateInput.value).toBe('');
    expect(screen.queryByText(/Sugerido según/)).toBeNull();
  });

  it('keeps the manual totals flow when there are no lines', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Impuestos'), { target: { value: '16' } });

    const dialog = await openCreateModal();
    expect(within(dialog).getByText('Distribuidor Andino')).toBeTruthy();
    expect(within(dialog).getByText(dateIn(5))).toBeTruthy();
    expect(within(dialog).getByText('Totales manuales')).toBeTruthy();
    expect(within(dialog).getByText('US$ 116.00')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear orden' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(payload).toMatchObject({ subtotal: 100, taxAmount: 16, total: 116 });
    expect(payload.lines).toBeUndefined();
  });

  it('moves notes to an optional field in the create confirmation modal', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });

    expect(screen.queryByLabelText('Notas (opcional)')).toBeNull();
    const dialog = await openCreateModal();
    expect(
      within(dialog).getByText(
        'Revisa los datos de la orden antes de confirmar. Puedes agregar una nota opcional.',
      ),
    ).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('Notas (opcional)'), {
      target: { value: 'Entregar en mostrador' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear orden' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(payload).toMatchObject({ notes: 'Entregar en mostrador' });
  });

  it('cancels the confirmation modal without submitting the order', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });

    const dialog = await openCreateModal();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('selects a vendor with the keyboard through the combobox', async () => {
    const dateInput = renderForm();
    const combo = screen.getByRole('combobox', { name: 'Proveedor' });
    fireEvent.change(combo, { target: { value: 'Insumos' } });
    expect(combo.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(screen.getByRole('option', { name: /Insumos Rios/ })).toBeTruthy());
    fireEvent.keyDown(combo, { key: 'ArrowDown' });
    expect(combo.getAttribute('aria-activedescendant')).toBeTruthy();
    fireEvent.keyDown(combo, { key: 'Enter' });
    expect(dateInput.value).toBe(dateIn(3));
  });

  it('focuses an error summary linked to invalid fields after a blocked submit', async () => {
    renderForm();
    await goToProducts();
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const summary = await waitFor(() => {
      const alert = screen
        .getAllByRole('alert')
        .find((element) =>
          element.textContent?.includes('Revisa los campos marcados antes de continuar.'),
        );
      if (!alert) throw new Error('error summary not rendered');
      return alert;
    });
    expect(document.activeElement).toBe(summary);
    const combo = screen.getByRole('combobox', { name: 'Proveedor' });
    expect(combo.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('link', { name: /Proveedor/ }).getAttribute('href')).toBe(
      `#${combo.id}`,
    );
  });

  it('saves a draft with draft status', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    const dialog = await screen.findByRole('dialog', { name: 'Guardar borrador' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(payload.status).toBe('draft');
  });

  it('issues the order directly with issued status', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Emitir orden' }));

    const dialog = await screen.findByRole('dialog', { name: 'Emitir orden de compra' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Emitir orden' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(payload.status).toBe('issued');
  });

  it('applies the global discount to manual totals and the payload', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
    await goToProducts();
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Descuento global %'), { target: { value: '10' } });

    const dialog = await openCreateModal();
    expect(within(dialog).getByText('US$ 90.00')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Crear orden' }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(payload).toMatchObject({ globalDiscountRate: 10, globalDiscountAmount: 10, total: 90 });
  });
});
