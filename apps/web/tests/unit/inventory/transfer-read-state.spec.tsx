import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TransferListView } from '@/modules/inventory/views/TransferListView';

const state = vi.hoisted(() => ({
  list: {
    data: [] as unknown[] | undefined,
    isLoading: false,
    isError: false,
    error: null as unknown,
    refetch: vi.fn(),
    isFetching: false,
  },
  create: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function defaultListState(): typeof state.list {
  return {
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  };
}

function renderTransfer(
  route = '/inventory/transfers',
  listState: Partial<typeof state.list> = {},
) {
  state.list = { ...defaultListState(), ...listState };
  state.create = { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false };
  return render(
    <MemoryRouter initialEntries={[route]}>
      <LocationProbe />
      <TransferListView />
    </MemoryRouter>,
  );
}

const originSelect = () =>
  document.querySelector('#transfer-origin-warehouse') as HTMLSelectElement | null;
const destinationSelect = () =>
  screen.getByLabelText(/inventory\.transfer\.to/) as HTMLSelectElement;
const quantityInput = () =>
  screen.getByLabelText(/inventory\.transfer\.quantity/) as HTMLInputElement;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));
vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({ data, emptyMessage }: { data: unknown[]; emptyMessage: string }) => (
    <div>{data.length ? 'rows' : emptyMessage}</div>
  ),
}));
vi.mock('@/core/services/toast-service', () => ({
  toastService: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/modules/inventory/hooks/useTransfers', () => ({
  useTransfers: () => state.list,
  useCreateTransfer: () => state.create,
  useDispatchTransfer: () => ({}),
  useReceiveTransfer: () => ({}),
  useCancelTransfer: () => ({}),
}));
vi.mock('@/modules/inventory/hooks/useWarehouses', () => ({
  useWarehouses: () => ({
    data: [
      { id: 'wh-origin', name: 'Origen' },
      { id: 'wh-destination', name: 'Destino' },
    ],
  }),
}));
vi.mock('@/modules/inventory/hooks/useInventoryList', () => ({
  useInventoryList: () => ({}),
  useInventoryProducts: () => ({
    data: [{ id: 'p', sku: 'SKU-1', name: 'Producto', barcode: null }],
  }),
}));
vi.mock('@/modules/inventory/hooks/useStockMovements', () => ({
  useStockBalances: () => ({
    data: [{ productId: 'p', warehouseId: 'wh-origin', quantity: 10 }],
  }),
}));
vi.mock('@/modules/inventory/hooks/useReorderPoints', () => ({
  useReorderPoints: () => ({ data: [] }),
}));

describe('TransferListView read state', () => {
  it('shows the permission failure instead of a false empty list', () => {
    renderTransfer('/inventory/transfers', {
      data: undefined,
      isError: true,
      error: { isAxiosError: true, response: { status: 403 } },
    });
    expect(screen.getByRole('alert').textContent).toContain('common.readError.forbidden');
    expect(screen.queryByText('inventory.transfer.empty')).toBeNull();
  });
});

describe('TransferListView deep link contract', () => {
  it('treats destinationWarehouseId as destination and leaves origin empty', () => {
    renderTransfer(
      '/inventory/transfers?productId=p&destinationWarehouseId=wh-destination&quantity=2',
    );

    expect(originSelect()?.value).toBe('');
    expect(destinationSelect().value).toBe('wh-destination');
    expect(quantityInput().value).toBe('2');
    expect(document.activeElement?.id).toBe('transfer-origin-warehouse');
  });

  it('ignores the ambiguous legacy warehouseId param', () => {
    renderTransfer('/inventory/transfers?warehouseId=wh-destination');

    expect(originSelect()).toBeNull();
    expect(screen.getByTestId('location').textContent).toBe('?warehouseId=wh-destination');
  });

  it('lets the schema reject a zero quantity instead of replacing it with 1', async () => {
    renderTransfer(
      '/inventory/transfers?productId=p&destinationWarehouseId=wh-destination&quantity=0',
    );

    fireEvent.change(originSelect()!, { target: { value: 'wh-origin' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.create' }));

    expect(await screen.findByText('Ingresa una cantidad mayor que cero')).toBeTruthy();
    expect(state.create.mutateAsync).not.toHaveBeenCalled();
  });

  it('clears deep-link params after creating the transfer', async () => {
    renderTransfer(
      '/inventory/transfers?productId=p&destinationWarehouseId=wh-destination&quantity=2',
    );

    fireEvent.change(originSelect()!, { target: { value: 'wh-origin' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.create' }));

    await vi.waitFor(() =>
      expect(state.create.mutateAsync).toHaveBeenCalledWith({
        productId: 'p',
        fromWarehouseId: 'wh-origin',
        toWarehouseId: 'wh-destination',
        quantity: 2,
      }),
    );
    await vi.waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''));
    expect(originSelect()).toBeNull();
  });

  it('uses the same quantity step as the rest of the module', () => {
    renderTransfer(
      '/inventory/transfers?productId=p&destinationWarehouseId=wh-destination&quantity=2',
    );
    expect(quantityInput().step).toBe('0.01');
  });

  it('clears deep-link params when the drawer is cancelled and reopens an empty form', () => {
    renderTransfer(
      '/inventory/transfers?productId=p&destinationWarehouseId=wh-destination&quantity=2',
    );

    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));

    expect(screen.getByTestId('location').textContent).toBe('');
    expect(originSelect()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'inventory.transfer.create' }));

    expect(originSelect()?.value).toBe('');
    expect(destinationSelect().value).toBe('');
    expect(quantityInput().value).toBe('');
  });
});
