import { AlertTriangle, Bell, Check, ClipboardCheck, Package, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Skeleton } from '@/core/components/Skeleton';
import { Tabs } from '@/core/components/Tabs';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/core/hooks/useNotifications';
import {
  formatNotificationTime,
  formatNotificationTitle,
  groupNotificationsByPeriod,
  summarizeApprovals,
} from '@/core/notifications/format';
import type { NotificationCategory, NotificationItem } from '@/core/notifications/types';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';

type TabKey = 'ALL' | NotificationCategory;

const TABS: TabKey[] = ['ALL', 'APPROVAL', 'STOCK', 'SYSTEM'];

const TAB_I18N_KEY: Record<TabKey, string> = {
  ALL: 'all',
  APPROVAL: 'approvals',
  STOCK: 'stock',
  SYSTEM: 'system',
};

const CATEGORY_ICON: Record<NotificationCategory, typeof Bell> = {
  APPROVAL: ClipboardCheck,
  STOCK: Package,
  SYSTEM: AlertTriangle,
};

interface NotificationsPopoverProps {
  onClose: () => void;
}

export function NotificationsPopover({ onClose }: NotificationsPopoverProps) {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>('ALL');
  const { data, isPending, isError, refetch } = useNotifications({ limit: 50 });
  const markOne = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const items = data?.items ?? [];
  const visibleItems = tab === 'ALL' ? items : items.filter((item) => item.category === tab);
  const groups = groupNotificationsByPeriod(visibleItems);
  const summary = summarizeApprovals(items);
  const unread = data?.unread ?? 0;

  const counts: Record<TabKey, number> = {
    ALL: items.length,
    APPROVAL: items.filter((item) => item.category === 'APPROVAL').length,
    STOCK: items.filter((item) => item.category === 'STOCK').length,
    SYSTEM: items.filter((item) => item.category === 'SYSTEM').length,
  };

  const goTo = (route: string | null) => {
    if (!route) return;
    navigate(route);
    onClose();
  };

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        className="fixed inset-0 z-40 cursor-default"
        onClick={onClose}
      />
      <dialog
        open
        aria-label={t('notifications.title')}
        className="absolute right-0 top-full z-50 m-0 mt-2 w-[min(92vw,26rem)] overflow-hidden rounded-2xl border border-border/80 bg-overlay/95 p-0 text-text-primary shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-accent" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t('notifications.title')}</h2>
            {unread > 0 && (
              <span
                data-testid="notifications-unread-badge"
                className="rounded-full bg-warning px-2 py-0.5 text-xs font-semibold text-on-warning"
              >
                {unread}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => markAll.mutate()}
            disabled={unread === 0}
            className="text-xs font-medium text-accent hover:underline disabled:opacity-40"
          >
            {t('notifications.markAllRead')}
          </button>
        </div>

        <Tabs
          items={TABS.map((key) => ({
            id: key,
            label: t(`notifications.tabs.${TAB_I18N_KEY[key]}`),
            count: counts[key],
          }))}
          value={tab}
          onValueChange={setTab}
          size="sm"
          ariaLabel={t('notifications.tabs.label')}
          className="border-border/70 px-2"
        />

        {summary.count > 0 && (
          <div className="m-3 rounded-xl border border-urgency-fg/10 bg-urgency p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-urgency-fg">
                  {t('notifications.urgency.title')}
                </p>
                <p className="mt-0.5 text-xs text-urgency-muted">
                  {t('notifications.urgency.subtitle')}
                  {summary.amount > 0 && (
                    <span className="ml-1 font-medium text-urgency-fg">
                      {new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-VE', {
                        style: 'currency',
                        currency: summary.currency ?? baseCurrency,
                        maximumFractionDigits: 2,
                      }).format(summary.amount)}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => goTo('/purchasing')}
                className="shrink-0 rounded-full bg-urgency-cta px-3 py-1.5 text-xs font-semibold text-urgency-cta-fg hover:opacity-90"
              >
                {t('notifications.review')}
              </button>
            </div>
            <div className="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-urgency-fg/10">
              <span
                className="bg-info"
                style={{ width: `${(summary.today / summary.count) * 100}%` }}
              />
              <span
                className="bg-accent"
                style={{ width: `${(summary.laterThisWeek / summary.count) * 100}%` }}
              />
              <span
                className="bg-success"
                style={{
                  width: `${((summary.count - summary.today - summary.laterThisWeek) / summary.count) * 100}%`,
                }}
              />
            </div>
            <p className="mt-2 text-[11px] text-urgency-muted">
              {t('notifications.urgency.breakdown')} · {summary.today}{' '}
              {t('notifications.urgency.today')} · {summary.laterThisWeek}{' '}
              {t('notifications.urgency.week')}
            </p>
          </div>
        )}

        <div className="max-h-[55vh] overflow-y-auto">
          {isPending && (
            <output aria-busy="true" className="block space-y-3 px-4 py-4">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3">
                  <Skeleton variant="circle" width={32} height={32} />
                  <div className="flex-1 space-y-2">
                    <Skeleton variant="text" width="80%" />
                    <Skeleton variant="text" width="45%" />
                  </div>
                </div>
              ))}
            </output>
          )}

          {!isPending && isError && (
            <div className="px-4 py-6 text-center text-xs text-text-muted">
              {t('notifications.error')}
              <button
                type="button"
                onClick={() => refetch()}
                className="ml-2 text-accent hover:underline"
              >
                {t('notifications.retry')}
              </button>
            </div>
          )}

          {!isPending && !isError && items.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-text-muted">
              {t('notifications.empty')}
            </p>
          )}

          {!isPending && !isError && visibleItems.length === 0 && items.length > 0 && (
            <p className="px-4 py-8 text-center text-xs text-text-muted">
              {t('notifications.emptyTab')}
            </p>
          )}

          {!isPending &&
            !isError &&
            groups.map((group) => (
              <div key={group.key}>
                <p className="sticky top-0 bg-overlay/95 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  {t(`notifications.groups.${group.key}`)}
                </p>
                {group.items.map((item) => (
                  <NotificationRow
                    key={item.id}
                    item={item}
                    t={t}
                    locale={locale}
                    onOpen={() => goTo(item.actionRoute)}
                    onRead={() => markOne.mutate(item.id)}
                  />
                ))}
              </div>
            ))}
        </div>

        <div className="border-t border-border/70">
          <button
            type="button"
            onClick={() => goTo('/settings')}
            className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
          >
            <span className="flex items-center gap-2">
              <Settings2 size={14} />
              {t('notifications.settings')}
            </span>
            <span aria-hidden="true">&gt;</span>
          </button>
        </div>
      </dialog>
    </>
  );
}

interface NotificationRowProps {
  item: NotificationItem;
  t: (key: string) => string;
  locale: string;
  onOpen: () => void;
  onRead: () => void;
}

function NotificationRow({ item, t, locale, onOpen, onRead }: NotificationRowProps) {
  const Icon = CATEGORY_ICON[item.category];
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-surface-hover text-text-secondary">
        <Icon size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          className="block max-w-full truncate text-left text-sm font-medium hover:text-accent"
        >
          {formatNotificationTitle(t, item)}
        </button>
        <p className="mt-0.5 truncate text-xs text-text-muted">
          {t(`notifications.categories.${item.category.toLowerCase()}`)} ·{' '}
          {formatNotificationTime(item, locale)}
        </p>
      </div>
      {!item.read && (
        <>
          <span
            data-testid="notification-unread-dot"
            className="mt-2 h-2 w-2 shrink-0 rounded-full bg-info"
            aria-hidden="true"
          />
          <button
            type="button"
            aria-label={t('notifications.markAsRead')}
            onClick={onRead}
            className="mt-0.5 rounded p-1 text-text-muted hover:bg-surface-hover hover:text-accent"
          >
            <Check size={14} />
          </button>
        </>
      )}
    </div>
  );
}
