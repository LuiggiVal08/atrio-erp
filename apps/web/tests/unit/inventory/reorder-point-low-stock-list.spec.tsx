import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReorderPointListView } from '@/modules/inventory/views/ReorderPointListView';

vi.mock('@/modules/inventory/hooks/useReorderPoints', () => ({
  useReorderPoints: () => ({
    data: [
      {
        id: 'rp-1',
        productId: 'prod-1',
        warehouseId: 'wh-1',
        minQuantity: 5,
        maxQuantity: 12,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    isLoading: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useLowStock: () => ({
    data: [
      {
        productId: 'prod-1',
        warehouseId: 'wh-1',
        currentQuantity: 2,
        minQuantity: 5,
        maxQuantity: 12,
        suggestedQuantity: 10,
        productName: 'Tubo PVC',
        productSku: 'PVC-001',
        warehouseName: 'Almacén Central',
      },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useReplenishmentAdvice: () => ({
    data: [
      {
        productId: 'prod-1',
        warehouseId: 'wh-1',
        need: 10,
        action: 'transfer+buy',
        transfers: [
          {
            fromWarehouseId: 'wh-2',
            fromWarehouseName: 'Almacén Norte',
            availableQuantity: 8,
            protectedQuantity: 5,
            transferableQuantity: 3,
            quantity: 3,
          },
        ],
        buyQuantity: 7,
      },
    ],
    refetch: vi.fn(),
  }),
  useSetReorderPoint: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteReorderPoint: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/inventory/hooks/useTransfers', () => ({
  useCreateTransfer: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryProducts: () => ({ data: [] }),
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({ useWarehouses: () => ({ data: [] }) }));

afterEach(cleanup);

describe('reorder point low-stock list', () => {
  it('identifies the shortage and shows the suggested replenishment quantity', () => {
    render(
      <MemoryRouter>
        <ReorderPointListView />
      </MemoryRouter>,
    );
    expect(screen.getByText('Tubo PVC')).toBeTruthy();
    expect(screen.getByText('PVC-001')).toBeTruthy();
    expect(screen.getByText('Almacén Central')).toBeTruthy();
    expect(screen.getByText('Sugerido: 10')).toBeTruthy();
    expect(screen.getByText('Recomendado: Transferir 3 y comprar 7')).toBeTruthy();
  });

  it('keeps the low-stock panel inside the same scrollable area as the table', () => {
    const { container } = render(
      <MemoryRouter>
        <ReorderPointListView />
      </MemoryRouter>,
    );
    const lowStock = container.querySelector('section[aria-labelledby="low-stock-title"]');
    const scrollArea = lowStock?.closest('.overflow-y-auto');

    expect(scrollArea).toBeTruthy();
    expect(scrollArea?.querySelector('table')).toBeTruthy();
    expect(scrollArea?.classList.contains('m-6')).toBe(true);
    expect(scrollArea?.classList.contains('p-6')).toBe(false);
  });

  it('explains the difference between calculated alerts and configured rules', () => {
    render(
      <MemoryRouter>
        <ReorderPointListView />
      </MemoryRouter>,
    );

    expect(screen.getByText('1 bajo mínimo')).toBeTruthy();
    expect(screen.getByText('Calculado')).toBeTruthy();
    expect(
      screen.getByText(
        'Alertas calculadas con el stock actual; cambian solas y no se editan aquí.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Configuración')).toBeTruthy();
    expect(screen.getByText('Reglas de reposición configuradas')).toBeTruthy();
    expect(
      screen.getByText(
        'Umbrales por producto y almacén; alimentan las alertas de arriba y se gestionan aquí.',
      ),
    ).toBeTruthy();
  });
});
