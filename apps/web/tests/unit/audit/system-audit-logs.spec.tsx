import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SystemAuditLogsView } from '@/modules/audit/views/SystemAuditLogsView';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({ default: { get: vi.fn() } }));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'en-US' }),
}));

vi.mock('@/core/components/VirtualGrid', () => ({
  VirtualGrid: ({ data, onRowClick, emptyMessage, loading }: any) => (
    <div>
      {loading
        ? 'loading-rows'
        : data.length === 0
          ? emptyMessage
          : data.map((row: any) => (
              <button key={row.id} type="button" onClick={() => onRowClick(row)}>
                {row.id}
              </button>
            ))}
    </div>
  ),
}));

vi.mock('@/modules/audit/components/AuditDetailDrawer', () => ({
  AuditDetailDrawer: ({ item }: { item: { id: string } | null }) => (
    <div>{item ? `detail:${item.id}` : 'detail:closed'}</div>
  ),
}));

const logItem = {
  id: 'log-1',
  action: 'UPDATE',
  entityType: 'Product',
  createdAt: '2026-01-01T00:00:00Z',
};
const loginItem = {
  id: 'login-1',
  email: 'admin@test.com',
  status: 'FAILED',
  createdAt: '2026-01-01T00:00:00Z',
};

function renderView(path = '/audit/logs') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <SystemAuditLogsView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SystemAuditLogsView', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('/activity')) return { data: { items: [], total: 0 } };
      if (url.includes('/login-history')) return { data: { items: [loginItem], total: 1 } };
      if (url.includes('/system-events')) return { data: { items: [], total: 0 } };
      return { data: { items: [logItem], total: 1 } };
    });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('renders the four tabs and loads audit logs by default', async () => {
    renderView();

    expect(screen.getByRole('tab', { name: 'audit.tabs.logs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'audit.tabs.activity' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'audit.tabs.logins' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'audit.tabs.events' })).toBeInTheDocument();
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        '/admin/audit-logs',
        expect.objectContaining({ params: expect.objectContaining({ limit: 25, offset: 0 }) }),
      ),
    );
  });

  it('switches to the activity feed tab and requests its endpoint', async () => {
    renderView();

    fireEvent.click(screen.getByRole('tab', { name: 'audit.tabs.activity' }));

    expect(screen.getByRole('tab', { name: 'audit.tabs.activity' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        '/admin/audit-logs/activity',
        expect.objectContaining({ params: expect.objectContaining({ limit: 25, offset: 0 }) }),
      ),
    );
  });

  it('sends tab-specific filters and resets pagination', async () => {
    renderView();

    fireEvent.click(screen.getByRole('tab', { name: 'audit.tabs.logins' }));
    fireEvent.change(await screen.findByLabelText('audit.filters.email'), {
      target: { value: 'admin' },
    });

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(
        '/admin/audit-logs/login-history',
        expect.objectContaining({ params: expect.objectContaining({ email: 'admin', offset: 0 }) }),
      ),
    );
  });

  it('opens the detail drawer for a clicked row', async () => {
    renderView();

    fireEvent.click(await screen.findByRole('button', { name: 'log-1' }));

    expect(screen.getByText('detail:log-1')).toBeInTheDocument();
  });

  it('honors the tab query parameter for deep links', async () => {
    renderView('/audit/logs?tab=events');

    expect(screen.getByRole('tab', { name: 'audit.tabs.events' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('/admin/audit-logs/system-events', expect.anything()),
    );
  });
});
