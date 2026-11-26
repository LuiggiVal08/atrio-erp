import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '@/shared/lib/api/client';
import { PurchaseOrderFormView } from '@/modules/purchases/views/PurchaseOrderFormView';

const vendors = vi.hoisted(() => [
  { id: 'v1', legalName: 'Distribuidor Andino', taxId: 'J-111', deliveryDays: 5 },
  { id: 'v2', legalName: 'Importadora Caribe', taxId: 'J-222', deliveryDays: null },
  { id: 'v3', legalName: 'Insumos Rios', taxId: 'J-333', deliveryDays: 3 },
]);
const products = vi.hoisted(() => [] as any[]);

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockImplementation((url: string) => {
      if (url === '/client-vendor/vendors') return Promise.resolve({ data: vendors });
      if (url === '/localization/pricing-currency') {
        return Promise.resolve({ data: { baseCurrency: 'VES', currency: 'USD', source: 'tenant' } });
      }
      return Promise.resolve({ data: [] });
    }),
    post: vi.fn().mockResolvedValue({ data: { id: 'order-1' } }),
  },
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({ useInventoryProducts: () => ({ data: products }) }));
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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}><PurchaseOrderFormView /></QueryClientProvider>
    </MemoryRouter>,
  );
  return document.querySelector('input[type="date"]') as HTMLInputElement;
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
  products.length = 0;
});

describe('PurchaseOrderFormView expected date prefill from vendor delivery days', () => {
  it('renders the order form copy from the catalog', () => {
    renderForm();

    expect(screen.getByRole('heading', { name: 'Nueva orden' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Proveedor y fecha esperada' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar proveedor...')).toBeTruthy();
    expect(screen.getByText('Buscar producto')).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar producto (SKU o nombre)...')).toBeTruthy();
    expect(screen.getAllByText(/Agrega productos para calcular/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('purchasing.');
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
    expect(await screen.findByText(/Costo proveedor US\$ 5\.10 · Precio venta US\$ 8\.50/)).toBeTruthy();
  });

  it('shows currency symbols in the order totals', async () => {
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
    fireEvent.click(await screen.findByRole('button', { name: /BTI-BRK-1P-20A/ }));

    const totals = screen.getByRole('region', { name: 'Totales de la orden' });
    expect(within(totals).getByText('US$ 5.10')).toBeTruthy();
    expect(within(totals).getByText('US$ 0.82')).toBeTruthy();
    expect(within(totals).getByText('US$ 5.92')).toBeTruthy();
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
    fireEvent.change(screen.getByLabelText('Subtotal'), { target: { value: '100' } });

    expect(screen.queryByLabelText('Notas (opcional)')).toBeNull();
    const dialog = await openCreateModal();
    expect(within(dialog).getByText('Revisa los datos de la orden antes de confirmar. Puedes agregar una nota opcional.')).toBeTruthy();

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
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const summary = await waitFor(() => {
      const alert = screen.getAllByRole('alert').find((element) =>
        element.textContent?.includes('Revisa los campos marcados antes de continuar.'),
      );
      if (!alert) throw new Error('error summary not rendered');
      return alert;
    });
    expect(document.activeElement).toBe(summary);
    const combo = screen.getByRole('combobox', { name: 'Proveedor' });
    expect(combo.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('link', { name: /Proveedor/ }).getAttribute('href')).toBe(`#${combo.id}`);
  });

  it('saves a draft with draft status', async () => {
    renderForm();
    await selectVendor('Distribuidor Andino');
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
