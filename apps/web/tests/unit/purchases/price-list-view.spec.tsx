import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PriceList } from '@/modules/purchases/hooks/usePriceLists';
import { PriceListListView } from '@/modules/purchases/views/PriceListListView';

const spies = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  priceLists: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/modules/purchases/hooks/usePriceLists', () => ({
  usePriceLists: () => ({
    data: spies.priceLists,
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
  useCreatePriceList: () => ({ mutateAsync: spies.mutateAsync, isPending: false }),
}));
vi.mock('@/shared/hooks/useVendors', () => ({
  useVendors: () => ({ data: [{ id: 'v1', legalName: 'Proveedor 1' }] }),
}));
vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({
    data,
    columns,
  }: {
    data: PriceList[];
    columns: Array<{
      key: string;
      label: string;
      render?: (value: unknown, row: PriceList) => unknown;
    }>;
  }) =>
    createElement(
      'div',
      { 'data-testid': 'price-list-grid' },
      createElement(
        'div',
        null,
        columns.map((column) => createElement('span', { key: column.key }, column.label)),
      ),
      data.map((row) =>
        createElement(
          'div',
          { key: row.id, 'data-testid': `row-${row.id}` },
          columns.map((column) =>
            createElement(
              'span',
              { key: column.key },
              String(
                column.render
                  ? column.render((row as unknown as Record<string, unknown>)[column.key], row)
                  : (row as unknown as Record<string, unknown>)[column.key],
              ),
            ),
          ),
        ),
      ),
    ),
}));
vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));
vi.mock('@/shared/hooks/useReferenceCurrency', () => ({ useReferenceCurrency: () => 'USD' }));

function renderView() {
  render(
    <MemoryRouter>
      <PriceListListView />
    </MemoryRouter>,
  );
}

function openForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Nueva lista' }));
  return screen.getByRole('dialog', { name: 'Nueva lista' });
}

beforeEach(() => {
  spies.priceLists.length = 0;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PriceListListView form', () => {
  it('blocks submission with an empty name', async () => {
    renderView();
    openForm();

    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() =>
      expect(
        screen.getAllByRole('alert').some((node) => node.textContent?.includes('obligatorio')),
      ).toBe(true),
    );
    expect(spies.mutateAsync).not.toHaveBeenCalled();
  });

  it('submits trimmed values and closes the form', async () => {
    spies.mutateAsync.mockResolvedValueOnce({ id: 'list-1' });
    renderView();
    openForm();

    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: '  Compra anual  ' } });
    fireEvent.change(screen.getAllByLabelText(/Proveedor/)[1], { target: { value: 'v1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Crear' })).toBeNull());
    expect(spies.mutateAsync).toHaveBeenCalledWith({
      name: 'Compra anual',
      vendorId: 'v1',
      currency: 'USD',
      validFrom: undefined,
      validTo: undefined,
      isActive: true,
    });
  });

  it('maps a server field error and keeps the form open', async () => {
    const error = new AxiosError('Request failed with status code 400');
    (error as { response?: unknown }).response = {
      status: 400,
      data: { errors: [{ field: 'name', message: 'Ya existe una lista con ese nombre' }] },
    };
    spies.mutateAsync.mockRejectedValueOnce(error);
    renderView();
    openForm();

    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: 'Compra anual' } });
    fireEvent.change(screen.getAllByLabelText(/Proveedor/)[1], { target: { value: 'v1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('alert')
          .some((node) => node.textContent?.includes('Ya existe una lista con ese nombre')),
      ).toBe(true),
    );
    expect(screen.getByLabelText(/Nombre/)).toBeTruthy();
  });
});

describe('PriceListListView grid', () => {
  it('shows the item count and current revision preview', () => {
    spies.priceLists.push({
      id: 'list-1',
      name: 'Compra anual',
      vendorId: 'v1',
      vendorName: 'Proveedor 1',
      currency: 'USD',
      isActive: true,
      revisionNumber: 2,
      itemCount: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    renderView();

    expect(screen.getByText('Revisión / ítems')).toBeTruthy();
    expect(screen.getByText('Rev. 2 · 3 ítems')).toBeTruthy();
  });
});
