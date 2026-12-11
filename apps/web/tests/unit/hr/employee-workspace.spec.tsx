import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTenantStore } from '@/core/tenant/store';
import { useDepartments } from '@/modules/hr/hooks/useDepartments';
import { useAdjustCompensation } from '@/modules/hr/hooks/useEmployees';
import { EmployeeFormView } from '@/modules/hr/views/EmployeeFormView';
import { EmployeeListView } from '@/modules/hr/views/EmployeeListView';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('@/shared/ui/DocumentInput', () => ({
  DocumentInput: ({ value, onChange }: any) => (
    <input aria-label="Documento" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/shared/ui/PhoneInput', () => ({ PhoneInput: () => null }));

function wrapperFor(client: QueryClient) {
  return ({ children }: any) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  useTenantStore.setState({ activeTenantId: 'tenant-a' });
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.endsWith('/departments'))
      return { data: [{ id: 'dept', name: 'Ventas', isActive: true }] };
    if (url.endsWith('/positions')) return { data: [] };
    if (url.endsWith('/employment-relationships')) return { data: [] };
    if (url === '/tenants/tenant-a' || url === '/tenants/tenant-b')
      return { data: { baseCurrency: 'VED' } };
    if (url.endsWith('/employees'))
      return {
        data: [
          {
            id: 'emp',
            firstName: 'Ana',
            lastName: 'Perez',
            identityDoc: '123',
            hireDate: '2026-01-01',
            baseSalary: 100,
            department: 'Ventas',
            position: 'Vendedor',
            status: 'active',
          },
        ],
      };
    return { data: null };
  });
  vi.mocked(api.post).mockResolvedValue({ data: {} });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('employee workspace regressions', () => {
  it('refetches departments with the new query key when the active tenant changes', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.mocked(api.get).mockImplementation((url: string) =>
      url.endsWith('/departments') ? new Promise(() => {}) : Promise.resolve({ data: null }),
    );
    renderHook(() => useDepartments(), { wrapper: wrapperFor(client) });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/tenants/tenant-a/departments'));

    act(() => useTenantStore.getState().setActiveTenant('tenant-b'));

    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/tenants/tenant-b/departments'));
    expect(client.getQueryCache().findAll({ queryKey: ['departments', 'tenant-b'] })).toHaveLength(
      1,
    );
  });

  it('offers VES instead of VED derived from the tenant base currency', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/employees/new']}>
          <Routes>
            <Route path="/employees/new" element={<EmployeeFormView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const options = await screen.findAllByRole('option');
    const codes = options.map((option) => (option as HTMLOptionElement).value);
    expect(codes).toContain('VES');
    expect(codes).not.toContain('VED');
    expect(options.map((option) => option.textContent)).toContain('VES · Bolívar (Bs.)');
  });

  it('refreshes employee and compensation views after adjusting compensation', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = wrapperFor(client);
    for (const key of [
      ['employees', 'tenant-a'],
      ['departments', 'tenant-a'],
      ['inventory', 'summary', 'tenant-a'],
      ['inventory', 'list', 'tenant-a'],
      ['current-compensation', 'rel', 'tenant-a'],
    ]) {
      client.setQueryData(key, []);
    }
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(<EmployeeListView />, { wrapper });
    renderHook(() => useAdjustCompensation('rel'), { wrapper });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/tenants/tenant-a/employees'));

    const { result } = renderHook(() => useAdjustCompensation('rel'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        agreementId: 'agreement',
        effectiveDate: '2026-01-01',
        currency: 'VES',
        reason: 'MERIT_INCREASE',
        components: [{ type: 'SALARY', amount: 150 }],
      });
    });

    for (const key of [
      ['employees', 'tenant-a'],
      ['departments', 'tenant-a'],
      ['inventory', 'summary', 'tenant-a'],
      ['inventory', 'list', 'tenant-a'],
      ['current-compensation', 'rel', 'tenant-a'],
    ]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: key });
    }
    await waitFor(() =>
      expect(
        vi
          .mocked(api.get)
          .mock.calls.filter(
            ([url]) => typeof url === 'string' && url.endsWith('/tenants/tenant-a/employees'),
          ),
      ).toHaveLength(2),
    );
  });
});
