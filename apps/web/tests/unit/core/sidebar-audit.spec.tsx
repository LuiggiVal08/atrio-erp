import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollText } from 'lucide-react';
import { Sidebar } from '@/core/components/Sidebar';
import { useSidebarStore } from '@/core/store/sidebar-store';

vi.mock('@/core/auth/store', () => ({
  useAuthStore: () => ({
    token: null,
    user: null,
    tenants: [],
    switchTenant: vi.fn(),
    fetchTenants: vi.fn(),
  }),
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'sidebar.audit.label' ? 'Audit' : key),
    locale: 'en-US',
  }),
}));

afterEach(() => cleanup());

describe('Sidebar', () => {
  it('renders the Audit module link', () => {
    useSidebarStore.setState({
      modules: [
        {
          id: 'reports',
          label: 'sidebar.reports.label',
          icon: ScrollText,
          route: '/reports/dashboard',
          permissions: [],
        },
        {
          id: 'audit',
          label: 'sidebar.audit.label',
          icon: ScrollText,
          route: '/audit/logs',
          permissions: ['audit:read'],
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/reports/dashboard']}>
        <Sidebar />
      </MemoryRouter>,
    );

    const link = document.querySelector('a[href="/audit/logs"]');
    expect(link).toBeInTheDocument();
    expect(link?.closest('nav')).toBeInTheDocument();
  });
});
