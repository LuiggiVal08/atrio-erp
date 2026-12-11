import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PurchaseOrderDetailView } from '@/modules/purchases/views/PurchaseOrderDetailView';
import { PurchaseOrderListView } from '@/modules/purchases/views/PurchaseOrderListView';

const { updateMutateAsync, receiveMutateAsync, markInTransitMutate, issueMutate, order } =
  vi.hoisted(() => ({
    updateMutateAsync: vi.fn(),
    receiveMutateAsync: vi.fn(),
    markInTransitMutate: vi.fn(),
    issueMutate: vi.fn(),
    order: {
      id: 'po-1',
      documentId: 'PO-0001',
      vendorId: 'v1',
      vendorName: 'Distribuidora Central',
      subtotal: 100,
      taxAmount: 0,
      total: 100,
      currency: 'VED',
      status: 'pending',
      expectedDate: '2030-01-15T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  }));

vi.mock('@/modules/purchases/hooks/usePurchaseOrders', () => ({
  usePurchaseOrders: () => ({
    data: [order],
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
  usePurchaseOrder: () => ({ data: order, isLoading: false }),
  useApprovePurchaseOrder: () => ({ mutate: vi.fn(), isPending: false }),
  useMarkPurchaseOrderInTransit: () => ({ mutate: markInTransitMutate, isPending: false }),
  useReceivePurchaseOrder: () => ({
    mutate: vi.fn(),
    mutateAsync: receiveMutateAsync,
    isPending: false,
  }),
  useCompleteReceivePurchaseOrder: () => ({ mutate: vi.fn(), isPending: false }),
  useDeletePurchaseOrder: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useUpdatePurchaseOrder: () => ({ mutateAsync: updateMutateAsync, isPending: false }),
  useUpdatePurchaseOrderStatus: () => ({ mutate: issueMutate, isPending: false }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({ data, columns }: { data: any[]; columns: any[] }) => (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.map((row, index) => (
          <tr key={index}>
            {columns.map((column) => (
              <td key={column.key}>
                {column.render
                  ? column.render(row[column.key], row)
                  : String(row[column.key] ?? '')}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}));
vi.mock('@/core/components/DocumentStateBadge', () => ({ DocumentStateBadge: () => null }));
vi.mock('@/core/components/DocumentTimeline', () => ({ DocumentTimeline: () => null }));

function renderDetail() {
  render(
    <MemoryRouter initialEntries={['/purchasing/po-1']}>
      <Routes>
        <Route path="/purchasing/:id" element={<PurchaseOrderDetailView />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  updateMutateAsync.mockResolvedValue({});
  receiveMutateAsync.mockResolvedValue({});
  order.status = 'pending';
  (order as { lines?: unknown }).lines = undefined;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('PurchaseOrderDetailView expected date editing', () => {
  it('shows the vendor name instead of the vendor id', () => {
    renderDetail();

    expect(screen.getByText('Distribuidora Central')).toBeTruthy();
    expect(screen.queryByText('v1')).toBeNull();
  });

  it('edits and saves the expected date', async () => {
    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    const input = document.querySelector('input[type="date"]') as HTMLInputElement;
    expect(input.value).toBe('2030-01-15');

    fireEvent.change(input, { target: { value: '2030-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(updateMutateAsync).toHaveBeenCalledWith({ id: 'po-1', expectedDate: '2030-02-01' }),
    );
  });

  it('cancels without saving', () => {
    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const input = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2030-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });
});

describe('PurchaseOrderDetailView receiving', () => {
  it('renders line columns in the expected order', () => {
    (order as { lines?: unknown }).lines = [
      {
        lineId: 'line-1',
        description: 'Esmeril Angular DeWalt',
        quantity: 10,
        unitPrice: 52,
      },
    ];

    renderDetail();

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Productos',
      'Ordenado',
      'Recibido',
      'Pendiente',
      'Costo unitario',
    ]);
  });

  it('hides receiving when lines have no product and warehouse', () => {
    order.status = 'approved';
    (order as { lines?: unknown }).lines = [
      {
        lineId: 'line-1',
        description: 'Purchase order',
        quantity: 1,
        unitPrice: 100,
        receivedQuantity: null,
        productId: null,
        warehouseId: null,
      },
    ];

    renderDetail();

    expect(screen.getByRole('status').textContent).toContain('no se puede recibir');
    expect(screen.queryByRole('button', { name: 'Recibir' })).toBeNull();
    expect(receiveMutateAsync).not.toHaveBeenCalled();
  });

  it('marks an approved order as in transit', () => {
    order.status = 'approved';
    (order as { lines?: unknown }).lines = [];

    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'Marcar en tránsito' }));
    expect(markInTransitMutate).toHaveBeenCalledWith('po-1');
  });

  it('shows the current step in the detail stepper', () => {
    order.status = 'in_transit';
    (order as { lines?: unknown }).lines = [];

    renderDetail();

    expect(screen.getByText('En tránsito').closest('[aria-current="step"]')).not.toBeNull();
  });

  it('sends damage and real unit cost with the receipt payload', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'op-1' });
    order.status = 'approved';
    (order as { lines?: unknown }).lines = [
      {
        lineId: 'line-1',
        description: 'Tubo PVC',
        quantity: 10,
        receivedQuantity: null,
        productId: 'p1',
        warehouseId: 'w1',
        unitPrice: 12,
      },
    ];

    renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Recibir' }));
    fireEvent.change(document.querySelector('#receipt-line-1')!, { target: { value: '2' } });
    fireEvent.change(document.querySelector('#receipt-damaged-line-1')!, {
      target: { value: '0.5' },
    });
    fireEvent.change(document.querySelector('#receipt-cost-line-1')!, { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }));

    await waitFor(() =>
      expect(receiveMutateAsync).toHaveBeenCalledWith({
        id: 'po-1',
        operationId: 'op-1',
        lines: [
          {
            lineId: 'line-1',
            productId: 'p1',
            warehouseId: 'w1',
            quantity: 2,
            damagedQuantity: 0.5,
            unitCost: 14,
          },
        ],
      }),
    );
  });

  it('sends lot metadata with the receipt payload', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'op-lot' });
    order.status = 'approved';
    (order as { lines?: unknown }).lines = [
      {
        lineId: 'line-1',
        description: 'Tubo PVC',
        quantity: 10,
        receivedQuantity: null,
        productId: 'p1',
        warehouseId: 'w1',
        unitPrice: 12,
      },
    ];

    renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Recibir' }));
    fireEvent.change(document.querySelector('#receipt-line-1')!, { target: { value: '2' } });
    fireEvent.change(document.querySelector('#receipt-lot-line-1')!, {
      target: { value: 'L-100' },
    });
    fireEvent.change(document.querySelector('#receipt-serial-line-1')!, {
      target: { value: 'SN-1' },
    });
    fireEvent.change(document.querySelector('#receipt-expiration-line-1')!, {
      target: { value: '2027-06-30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }));

    await waitFor(() =>
      expect(receiveMutateAsync).toHaveBeenCalledWith({
        id: 'po-1',
        operationId: 'op-lot',
        lines: [
          {
            lineId: 'line-1',
            productId: 'p1',
            warehouseId: 'w1',
            quantity: 2,
            lotNumber: 'L-100',
            serialNumber: 'SN-1',
            expirationDate: '2027-06-30',
          },
        ],
      }),
    );
  });

  it('sends the dispatch guide with the receipt payload', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'op-2' });
    order.status = 'approved';
    (order as { lines?: unknown }).lines = [
      {
        lineId: 'line-1',
        description: 'Tubo PVC',
        quantity: 10,
        receivedQuantity: null,
        productId: 'p1',
        warehouseId: 'w1',
        unitPrice: 12,
      },
    ];

    renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Recibir' }));
    fireEvent.change(screen.getByLabelText('Tipo de documento'), { target: { value: 'guide' } });
    fireEvent.change(screen.getByLabelText('N.º de guía/remito'), { target: { value: 'G-100' } });
    fireEvent.change(screen.getByLabelText('País'), { target: { value: 'VE' } });
    fireEvent.change(screen.getByLabelText('Fecha del documento'), {
      target: { value: '2026-01-10' },
    });
    fireEvent.change(screen.getByLabelText('Nota de la guía'), {
      target: { value: 'Entrega parcial' },
    });
    fireEvent.change(document.querySelector('#receipt-line-1')!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recepción' }));

    await waitFor(() =>
      expect(receiveMutateAsync).toHaveBeenCalledWith({
        id: 'po-1',
        operationId: 'op-2',
        dispatchGuide: {
          type: 'guide',
          number: 'G-100',
          country: 'VE',
          issuedAt: '2026-01-10T00:00:00.000Z',
          note: 'Entrega parcial',
        },
        lines: [{ lineId: 'line-1', productId: 'p1', warehouseId: 'w1', quantity: 2 }],
      }),
    );
  });

  it('issues a pending order', () => {
    order.status = 'pending';
    (order as { lines?: unknown }).lines = [];

    renderDetail();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir orden' }));

    expect(issueMutate).toHaveBeenCalledWith({ id: 'po-1', status: 'issued' });
  });
});

describe('PurchaseOrderListView vendor', () => {
  it('shows the vendor name instead of the vendor id', () => {
    render(
      <MemoryRouter>
        <PurchaseOrderListView />
      </MemoryRouter>,
    );

    expect(screen.getByRole('cell', { name: 'Distribuidora Central' })).toBeTruthy();
    expect(screen.queryByRole('cell', { name: 'v1' })).toBeNull();
  });
});
