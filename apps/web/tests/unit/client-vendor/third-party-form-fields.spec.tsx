import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { ComponentType } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ClientListView } from '@/modules/client-vendor/views/ClientListView';
import { VendorListView } from '@/modules/client-vendor/views/VendorListView';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
  },
}));
vi.mock('@/core/components/VirtualGrid', () => ({ VirtualGrid: () => null }));
vi.mock('@/shared/hooks/useClients', () => ({
  useClients: () => ({ data: [] }),
  useClientsPage: () => ({
    data: { data: [], total: 0 },
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));
vi.mock('@/shared/ui/DocumentInput', () => ({
  DocumentInput: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input
      aria-label="Documento"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
vi.mock('@/shared/ui/PhoneInput', () => ({ PhoneInput: () => null }));
vi.mock('@/shared/ui/AddressInput', () => ({ AddressInput: () => null }));

function renderView(Component: ComponentType) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Component />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('client-vendor module boundaries', () => {
  it('keeps the moved views and the legacy ficha endpoints together', () => {
    const webRoot = existsSync(resolve(process.cwd(), 'src/modules/client-vendor/index.tsx'))
      ? process.cwd()
      : resolve(process.cwd(), 'apps/web');
    const read = (path: string) =>
      readFileSync(resolve(webRoot, 'src/modules/client-vendor', path), 'utf8');

    const index = read('index.tsx');
    expect(index).not.toContain('@/modules/inventory/views/');
    expect(index).not.toContain('@/modules/inventory/hooks/useFichaTercero');

    const hook = read('hooks/useFichaTercero.ts');
    expect(hook).toContain('/client-vendor/${resource}/${id}');
    expect(hook).toContain("'vendor' ? 'vendors' : 'clients'");

    const vendor = read('views/VendorListView.tsx');
    expect(vendor).not.toContain('function Field(');
  });

  it('uses the error token for every client validation message', async () => {
    renderView(ClientListView);
    fireEvent.click(screen.getByRole('button', { name: /crear/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(
      screen.getAllByRole('alert').every((node) => node.className.includes('text-error')),
    ).toBe(true);
  });

  it('renders contact labels and errors through the shared field component', async () => {
    renderView(VendorListView);
    fireEvent.click(screen.getByRole('button', { name: /registrar proveedor/i }));
    fireEvent.click(screen.getByRole('button', { name: /agregar contacto/i }));
    fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Ana' } });

    const email = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'no-es-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      const errorId = email.getAttribute('aria-describedby');
      expect(errorId).toBe(`${email.id}-error`);
      const error = document.getElementById(errorId!);
      expect(error?.className).toContain('text-error');
      expect(error?.parentElement?.querySelector('label')?.htmlFor).toBe(email.id);
    });
  });

  it('keeps vendor creation error recovery working', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(
      Object.assign(new AxiosError('Request failed with status code 400'), {
        response: { status: 400, data: { message: ['email must be an email'] } },
      }),
    );

    renderView(VendorListView);
    fireEvent.click(screen.getByRole('button', { name: /registrar proveedor/i }));
    const legalName = screen.getByLabelText(/Razón Social/) as HTMLInputElement;
    fireEvent.change(legalName, { target: { value: 'Proveedor de prueba' } });
    fireEvent.change(screen.getAllByLabelText('Documento')[0], { target: { value: 'J123456789' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('El correo no es válido'),
    );
    expect(legalName.value).toBe('Proveedor de prueba');
  });
});
