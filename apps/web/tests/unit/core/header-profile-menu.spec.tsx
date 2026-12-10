import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Header } from '@/core/components/Header';
import { useAuthStore } from '@/core/auth/store';

vi.mock('@/core/hooks/useNotifications', () => ({
  useNotifications: () => ({ data: { unread: 0, items: [] } }),
}));

vi.mock('@/core/components/ThemeSwitcher', () => ({
  ThemeSwitcher: () => <button type="button">Theme</button>,
}));

vi.mock('@/core/components/SearchModal', () => ({
  SearchModal: () => null,
}));

vi.mock('@/core/components/NotificationsPopover', () => ({
  NotificationsPopover: () => null,
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null, tenants: [] });
});

describe('Header profile dropdown', () => {
  it('renders the pill trigger with user name, tenant subtitle, initials, and menu items', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      user: {
        id: 'u-1',
        name: 'Dr. Marko',
        email: 'marko@atrio.test',
        locale: 'es',
        enabledModules: ['reports'],
        tenantId: 't-1',
      },
      tenants: [
        { id: 't-1', slug: 'clinica', legalName: 'General Practitioner' },
      ],
    });

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

    const trigger = screen.getByRole('button', { name: 'Profile menu' });
    const avatar = trigger.querySelector('span[role="img"]');
    expect(avatar).toBeInTheDocument();
    expect(avatar).toHaveAttribute('aria-label', 'Dr. Marko');
    expect(avatar?.querySelector('svg')).not.toBeNull();
    expect(trigger).toHaveTextContent('Dr. Marko');
    expect(trigger).toHaveTextContent('General Practitioner');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu');
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /sidebar\.profile\.label/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /sidebar\.settings\.label/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /sidebar\.help\.label/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /auth\.logout/ })).toBeInTheDocument();
  });

  it('renders user image when imageUrl is provided', () => {
    useAuthStore.setState({
      user: {
        id: 'u-2',
        name: 'Ana Pérez',
        email: 'ana@atrio.test',
        imageUrl: 'https://example.com/avatar.jpg',
        locale: 'es',
        enabledModules: ['reports'],
        tenantId: 't-1',
      },
      tenants: [],
    });

    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', { name: 'Ana Pérez' });
    expect(img).toHaveAttribute('src', 'https://example.com/avatar.jpg');
    expect(screen.getByRole('button', { name: 'Profile menu' })).toHaveTextContent('ana@atrio.test');
  });
});
