import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ClientListView } from '@/modules/client-vendor/views/ClientListView';

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('@/shared/hooks/useClients', () => ({
  useClients: () => ({ data: [], isLoading: false, refetch: vi.fn(), isFetching: false }),
  useClientsPage: () => ({
    data: { data: [], total: 0, page: 1, pageSize: 25 },
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/modules/client-vendor/hooks/useCreateClient', () => ({
  useCreateClient: () => ({ mutateAsync, isPending: false }),
}));
vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));
vi.mock('@/shared/hooks/useGeo', () => ({
  useGeoCountries: () => ({ data: [], isPending: false }),
  useGeoStates: () => ({ data: [], isPending: false }),
  useGeoCities: () => ({ data: [], isPending: false }),
}));

function renderView() {
  render(
    <MemoryRouter>
      <ClientListView />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: /crear/i }));
}

function fillDocument(value: string) {
  const input = screen.getByPlaceholderText('Número de documento');
  const select = input.parentElement?.querySelector('select');
  if (!select) throw new Error('document type select not found');
  fireEvent.change(select, { target: { value: 'CI' } });
  fireEvent.change(input, { target: { value } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ClientListView form', () => {
  it('validates the email before calling the API', async () => {
    renderView();

    fireEvent.change(screen.getByLabelText(/Razón social/i), {
      target: { value: 'ACME' },
    });
    fillDocument('12345678');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'no-es-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('El correo no es válido'),
    );
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('does not render a separate fiscal identifier field', () => {
    renderView();
    expect(screen.queryByLabelText('RIF / NIT')).toBeNull();
  });

  it('submits the identity using the document as the tax id', async () => {
    mutateAsync.mockResolvedValueOnce({ id: 'client-1' });
    renderView();

    fireEvent.change(screen.getByLabelText(/Razón social/i), {
      target: { value: 'ACME' },
    });
    fillDocument('12345678');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        legalName: 'ACME',
        documentId: '12345678',
        identificationType: 'CI_VE',
        taxId: '12345678',
      }),
    );
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });
});

describe('ClientListView legal name autofill', () => {
  function typeField(label: string, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }

  it('builds the legal name from the four identity fields as they are typed', () => {
    renderView();
    const legalName = screen.getByLabelText(/Razón social/i) as HTMLInputElement;

    typeField('Primer Nombre', 'Ana');
    expect(legalName.value).toBe('Ana');
    typeField('Otros Nombres', 'María');
    expect(legalName.value).toBe('Ana María');
    typeField('Primer Apellido', 'Pérez');
    typeField('Segundo Apellido', 'García');

    expect(legalName.value).toBe('Ana María Pérez García');
  });

  it('keeps a manually edited legal name when the identity fields change', () => {
    renderView();
    typeField('Primer Nombre', 'Ana');
    const legalName = screen.getByLabelText(/Razón social/i) as HTMLInputElement;
    expect(legalName.value).toBe('Ana');

    fireEvent.change(legalName, { target: { value: 'Comercial ABC' } });
    typeField('Primer Apellido', 'Pérez');

    expect(legalName.value).toBe('Comercial ABC');
  });

  it('resumes autofill after the legal name is cleared', () => {
    renderView();
    typeField('Primer Nombre', 'Ana');
    const legalName = screen.getByLabelText(/Razón social/i) as HTMLInputElement;

    fireEvent.change(legalName, { target: { value: 'Comercial ABC' } });
    fireEvent.change(legalName, { target: { value: '' } });
    typeField('Primer Apellido', 'Pérez');

    expect(legalName.value).toBe('Ana Pérez');
  });

  it('submits the autofilled legal name and resets it for the next client', async () => {
    mutateAsync.mockResolvedValueOnce({ id: 'client-1' });
    renderView();
    typeField('Primer Nombre', 'Ana');
    typeField('Primer Apellido', 'Pérez');
    fillDocument('12345678');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ legalName: 'Ana Pérez', documentId: '12345678' }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /crear/i }));
    typeField('Primer Nombre', 'Luis');
    expect((screen.getByLabelText(/Razón social/i) as HTMLInputElement).value).toBe('Luis');
  });
});
