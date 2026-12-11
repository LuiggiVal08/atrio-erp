import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationsPopover } from '@/core/components/NotificationsPopover';
import type { NotificationItem } from '@/core/notifications/types';

const mocks = vi.hoisted(() => ({
  useNotifications: vi.fn(),
  markOne: vi.fn(),
  markAll: vi.fn(),
}));

vi.mock('@/core/hooks/useNotifications', () => ({
  useNotifications: mocks.useNotifications,
  useMarkNotificationRead: () => ({ mutate: mocks.markOne }),
  useMarkAllNotificationsRead: () => ({ mutate: mocks.markAll }),
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

const todayAt = (hours: number, minutes: number): string => {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
};

const item = (overrides: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n-1',
  category: 'APPROVAL',
  type: 'approval.purchase-order',
  titleKey: 'approval.purchaseOrder',
  params: { document: 'OC-001' },
  entityType: 'document',
  entityId: 'd-1',
  actionRoute: '/purchasing',
  severity: 'WARNING',
  dueAt: todayAt(18, 0),
  amount: 100,
  currency: 'VES',
  createdAt: todayAt(7, 52),
  read: false,
  ...overrides,
});

function renderPopover(onClose = vi.fn()) {
  const view = render(
    <MemoryRouter>
      <div className="relative">
        <NotificationsPopover onClose={onClose} />
      </div>
    </MemoryRouter>,
  );
  return { ...view, onClose };
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useNotifications.mockReturnValue({
    data: {
      items: [
        item(),
        item({
          id: 'n-2',
          category: 'STOCK',
          titleKey: 'stock.low',
          params: { product: 'PVC' },
          read: true,
          createdAt: '2026-11-03T10:00:00.000Z',
        }),
      ],
      total: 2,
      unread: 1,
    },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  });
});

describe('NotificationsPopover', () => {
  it('renders the header, tabs, urgency card and grouped feed', () => {
    renderPopover();

    const dialog = screen.getByRole('dialog', { name: 'notifications.title' });
    expect(within(dialog).getByText('notifications.title')).toBeInTheDocument();
    expect(within(dialog).getByTestId('notifications-unread-badge')).toHaveTextContent('1');
    expect(within(dialog).getByTestId('notifications-unread-badge')).toHaveClass(
      'bg-warning',
      'text-on-warning',
    );
    expect(
      within(dialog).getByRole('button', { name: 'notifications.markAllRead' }),
    ).toBeInTheDocument();

    for (const tab of ['all', 'approvals', 'stock', 'system']) {
      expect(
        within(dialog).getByRole('tab', { name: new RegExp(`notifications.tabs.${tab}`) }),
      ).toBeInTheDocument();
    }

    expect(within(dialog).getByText('notifications.urgency.title')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'notifications.review' })).toHaveClass(
      'rounded-full',
      'bg-urgency-cta',
      'text-urgency-cta-fg',
    );
    expect(within(dialog).getByText('notifications.groups.today')).toBeInTheDocument();
    expect(within(dialog).getByText('notifications.groups.earlier')).toBeInTheDocument();
    expect(screen.getAllByTestId('notification-unread-dot')).toHaveLength(1);
    expect(screen.getByTestId('notification-unread-dot')).toHaveClass('bg-info');
    expect(
      within(dialog).getByRole('button', { name: 'notifications.settings' }),
    ).toBeInTheDocument();
  });

  it('filters the feed when a tab is selected', async () => {
    renderPopover();
    const dialog = screen.getByRole('dialog');

    await userEvent.click(within(dialog).getByRole('tab', { name: /notifications.tabs.stock/ }));

    expect(within(dialog).getByText('notifications.types.stock.low (PVC)')).toBeInTheDocument();
    expect(
      within(dialog).queryByText('notifications.types.approval.purchaseOrder (OC-001)'),
    ).not.toBeInTheDocument();
  });

  it('marks one and all notifications as read', async () => {
    renderPopover();
    const dialog = screen.getByRole('dialog');

    await userEvent.click(within(dialog).getByRole('button', { name: 'notifications.markAsRead' }));
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'notifications.markAllRead' }),
    );

    expect(mocks.markOne).toHaveBeenCalledWith('n-1');
    expect(mocks.markAll).toHaveBeenCalledOnce();
  });

  it('shows skeletons while loading and an empty state when there are no alerts', () => {
    mocks.useNotifications.mockReturnValue({ data: undefined, isPending: true });
    const { unmount } = renderPopover();
    expect(screen.getByRole('status')).toBeInTheDocument();
    unmount();

    mocks.useNotifications.mockReturnValue({
      data: { items: [], total: 0, unread: 0 },
      isPending: false,
    });
    renderPopover();
    expect(screen.getByText('notifications.empty')).toBeInTheDocument();
  });

  it('closes on Escape', async () => {
    const { onClose } = renderPopover();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
