import type { NotificationItem } from './types';

type Translate = (key: string) => string;

export interface NotificationGroup {
  key: 'today' | 'earlier';
  items: NotificationItem[];
}

export interface ApprovalSummary {
  count: number;
  today: number;
  laterThisWeek: number;
  amount: number;
  currency: string | null;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function groupNotificationsByPeriod(
  items: NotificationItem[],
  now = new Date(),
): NotificationGroup[] {
  const today = items.filter((item) => isSameDay(new Date(item.createdAt), now));
  const earlier = items.filter((item) => !isSameDay(new Date(item.createdAt), now));
  const groups: NotificationGroup[] = [
    { key: 'today', items: today },
    { key: 'earlier', items: earlier },
  ];
  return groups.filter((group) => group.items.length > 0);
}

export function summarizeApprovals(items: NotificationItem[], now = new Date()): ApprovalSummary {
  const approvals = items.filter((item) => item.category === 'APPROVAL');
  const weekEnd = new Date(now);
  weekEnd.setDate(weekEnd.getDate() + 7);

  let today = 0;
  let laterThisWeek = 0;
  for (const item of approvals) {
    const date = new Date(item.dueAt ?? item.createdAt);
    if (isSameDay(date, now)) today += 1;
    else if (date > now && date <= weekEnd) laterThisWeek += 1;
  }

  return {
    count: approvals.length,
    today,
    laterThisWeek,
    amount: Math.round(approvals.reduce((sum, item) => sum + (item.amount ?? 0), 0) * 100) / 100,
    currency: approvals.find((item) => item.currency)?.currency ?? null,
  };
}

export function formatNotificationTitle(t: Translate, item: NotificationItem): string {
  const template = t(`notifications.types.${item.titleKey}`);
  const consumed = new Set<string>();
  let text = template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    consumed.add(key);
    const value = item.params[key];
    return value === null || value === undefined ? '' : String(value);
  });

  const extra = Object.entries(item.params)
    .filter(
      ([key, value]) => !consumed.has(key) && value !== null && value !== undefined && value !== '',
    )
    .map(([, value]) => String(value));
  if (extra.length > 0) text += ` (${extra.join(' · ')})`;
  return text;
}

export function formatNotificationTime(item: NotificationItem, locale = 'es'): string {
  const date = new Date(item.createdAt);
  const isToday = isSameDay(date, new Date());
  return new Intl.DateTimeFormat(
    locale === 'en' ? 'en-US' : 'es-ES',
    isToday ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' },
  ).format(date);
}
