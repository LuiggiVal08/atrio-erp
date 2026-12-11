import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildClientsCsv, VendorListView } from '@/modules/client-vendor/views/VendorListView';
import { formatMoney } from '@/shared/lib/format';

const mocks = vi.hoisted(() => ({
  vendors: [] as any[],
  invoices: [] as any[],
  clients: [] as any[],
}));

vi.mock('@/modules/client-vendor/hooks/useCreateVendor', () => ({
  useCreateVendor: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/shared/hooks/useVendors', () => ({
  useVendors: () => ({ data: mocks.vendors, isPending: false }),
  useVendorsPage: () => ({
    data: { data: mocks.vendors, total: mocks.vendors.length },
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock('@/shared/hooks/useClients', () => ({ useClients: () => ({ data: mocks.clients }) }));
vi.mock('@/shared/hooks/useCategories', () => ({ useCategories: () => ({ data: [] }) }));
vi.mock('@/modules/inventory/hooks/useBrands', () => ({ useBrands: () => ({ data: [] }) }));
vi.mock('@/modules/purchases/hooks/usePurchaseInvoices', () => ({
  usePurchaseInvoices: () => ({ data: mocks.invoices }),
}));

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VendorListView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  mocks.vendors = [];
  mocks.invoices = [];
  mocks.clients = [];
  vi.clearAllMocks();
});

describe('VendorListView KPI reference layout', () => {
  it('renders Filtros, Registrar proveedor, Descargar CSV and Más opciones in list header', () => {
    renderView();
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar proveedor' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Descargar CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Más opciones' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Registrar proveedor' })).toBeNull();
  });

  it('opens Filtros with Estado', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
    expect(screen.getByLabelText(/Estado/)).toBeTruthy();
  });

  it('builds clients CSV with escaping, BOM and CRLF', () => {
    const csv = buildClientsCsv([
      {
        id: 'c1',
        legalName: 'Cliente, "A"',
        documentId: 'J-1',
        taxId: 'J-1',
        email: 'a@b.com',
        phone: '123',
      },
    ]);
    expect(csv.startsWith('\uFEFF"Cliente"')).toBe(true);
    expect(csv).toContain('"Cliente, ""A"""');
    expect(csv).toContain('"RIF / CI"');
    expect(csv).toContain('\r\n');
  });

  it('uses reference KPI order', () => {
    renderView();
    const total = screen.getByText('Proveedores totales');
    const distribution = screen.getByText('Distribución');
    const conditions = screen.getByText('Condiciones de pago');
    const payable = screen.getByText('Cuentas por pagar');
    expect(
      total.compareDocumentPosition(distribution) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      distribution.compareDocumentPosition(conditions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      conditions.compareDocumentPosition(payable) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('derives payment terms range and credit/cash breakdown', () => {
    mocks.vendors = [
      { id: '1', legalName: 'A', paymentTerms: 'credito-30' },
      { id: '2', legalName: 'B', paymentTerms: 'credito-7' },
      { id: '3', legalName: 'C', paymentTerms: 'contado' },
    ];
    renderView();
    const card = screen.getByText('Condiciones de pago').closest('div');
    expect(screen.getByText('7-30 días')).toBeTruthy();
    expect(card?.parentElement?.textContent ?? card?.textContent).toContain(
      'Días crédito promedio',
    );
    expect(screen.getByText(/Plazo promedio/).textContent).toContain('2 Crédito');
    expect(screen.getByText(/Plazo promedio/).textContent).toContain('1 Contado');
  });

  it('computes outstanding payables, overdue amounts, active orders, exclusions and exchange rate', () => {
    mocks.invoices = [
      {
        id: '1',
        status: 'pending',
        total: 100,
        paidAmount: 30,
        creditedAmount: 10,
        exchangeRate: 2,
        baseCurrency: 'USD',
        dueDate: '2020-01-01',
        vendorId: 'v1',
      },
      {
        id: '2',
        status: 'partially_paid',
        total: 50,
        paidAmount: 10,
        creditedAmount: 0,
        exchangeRate: 1,
        baseCurrency: 'USD',
        dueDate: '2999-01-01',
        vendorId: 'v2',
      },
      {
        id: '3',
        status: 'paid',
        total: 90,
        paidAmount: 90,
        creditedAmount: 0,
        exchangeRate: 1,
        baseCurrency: 'USD',
        dueDate: '2020-01-01',
        vendorId: 'v3',
      },
      {
        id: '4',
        status: 'cancelled',
        total: 999,
        paidAmount: 0,
        creditedAmount: 0,
        exchangeRate: 1,
        baseCurrency: 'USD',
        dueDate: '2020-01-01',
        vendorId: 'v4',
      },
      {
        id: '5',
        status: 'draft',
        total: 999,
        paidAmount: 0,
        creditedAmount: 0,
        exchangeRate: 1,
        baseCurrency: 'USD',
        dueDate: '2020-01-01',
        vendorId: 'v5',
      },
    ];
    renderView();
    const payableTitle = screen.getByText('Cuentas por pagar');
    const card =
      payableTitle.closest('.min-h-\\[132px\\]') ?? payableTitle.parentElement?.parentElement;
    expect(card?.textContent).toContain(formatMoney(160, 'USD'));
    expect(card?.textContent).toContain(formatMoney(120, 'USD'));
    expect(card?.textContent).toContain('2 órdenes');
  });
});
