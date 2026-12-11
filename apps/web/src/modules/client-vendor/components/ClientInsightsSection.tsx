import { Megaphone, Package, Receipt, Repeat, ShoppingBag, Users } from 'lucide-react';

import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import { formatRelativeTime } from '@/shared/lib/relative-time';

import { useClientInsights } from '../hooks/useClientInsights';

const statusClass: Record<string, string> = {
  paid: 'bg-success/10 text-success',
  posted: 'bg-success/10 text-success',
  approved: 'bg-info/10 text-info',
  draft: 'bg-surface-hover text-text-secondary',
  cancelled: 'bg-error/10 text-error',
};

function Stat({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-hover/40 p-3">
      <div className="flex items-center gap-2 text-accent">
        {icon}
        <span className="text-xl font-bold text-text-primary">{value}</span>
      </div>
      <p className="mt-1 text-xs text-text-secondary">{label}</p>
      {hint && <p className="mt-0.5 text-[11px] text-text-muted">{hint}</p>}
    </div>
  );
}

export function ClientInsightsSection({ clientId }: { clientId: string }) {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const { data, isLoading, isError } = useClientInsights(clientId);

  if (isLoading) {
    return (
      <section className="rounded-lg border border-border bg-surface p-6">
        <CardSkeleton lines={6} />
      </section>
    );
  }

  if (!data) {
    return (
      <section className="rounded-lg border border-border bg-surface p-6">
        <h2 className="mb-2 text-sm font-bold text-text-primary">
          {t('crm.ficha.insights.title')}
        </h2>
        <p className="text-xs text-text-secondary">
          {isError ? t('crm.ficha.saveError') : t('crm.ficha.insights.noData')}
        </p>
      </section>
    );
  }

  const summary = data.summary ?? {
    totalOrders: 0,
    totalSpent: 0,
    averageTicket: 0,
    firstPurchaseAt: null,
    lastPurchaseAt: null,
    daysSinceLastPurchase: null,
    purchaseFrequencyPerMonth: 0,
    interactions: 0,
    lastInteractionAt: null,
  };
  const preferences = data.preferences ?? { categories: [], brands: [] };
  const recentOrders = data.recentOrders ?? [];
  const topProducts = data.topProducts ?? [];
  const campaigns = data.campaigns ?? { available: false, total: 0 };
  const lastPurchase = summary.lastPurchaseAt
    ? formatRelativeTime(summary.lastPurchaseAt, locale)
    : t('crm.ficha.insights.never');

  return (
    <section className="rounded-lg border border-border bg-surface p-6">
      <div className="mb-4">
        <h2 className="text-sm font-bold text-text-primary">{t('crm.ficha.insights.title')}</h2>
        <p className="mt-0.5 text-xs text-text-secondary">{t('crm.ficha.insights.subtitle')}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          icon={<ShoppingBag size={16} aria-hidden="true" />}
          label={t('crm.ficha.insights.totalOrders')}
          value={String(summary.totalOrders)}
        />
        <Stat
          icon={<Receipt size={16} aria-hidden="true" />}
          label={t('crm.ficha.insights.totalSpent')}
          value={formatMoney(summary.totalSpent, baseCurrency)}
        />
        <Stat
          icon={<Receipt size={16} aria-hidden="true" />}
          label={t('crm.ficha.insights.averageTicket')}
          value={formatMoney(summary.averageTicket, baseCurrency)}
        />
        <Stat
          icon={<Repeat size={16} aria-hidden="true" />}
          label={t('crm.ficha.insights.frequency')}
          value={`${summary.purchaseFrequencyPerMonth} ${t('crm.ficha.insights.frequencyUnit')}`}
        />
        <Stat
          icon={<Users size={16} aria-hidden="true" />}
          label={t('crm.ficha.insights.interactions')}
          value={String(summary.interactions)}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border p-3">
          <p className="text-xs text-text-secondary">{t('crm.ficha.insights.lastPurchase')}</p>
          <p className="mt-0.5 text-sm font-semibold text-text-primary">{lastPurchase}</p>
          {summary.daysSinceLastPurchase !== null && (
            <p className="text-[11px] text-text-muted">
              {t('crm.ficha.insights.daysSince')}: {summary.daysSinceLastPurchase}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-border p-3">
          <div className="flex items-center gap-2 text-text-secondary">
            <Megaphone size={14} aria-hidden="true" />
            <p className="text-xs">{t('crm.ficha.insights.campaigns')}</p>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-text-primary">
            {campaigns.available
              ? String(campaigns.total)
              : t('crm.ficha.insights.campaignsUnavailable')}
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-secondary">
            {t('crm.ficha.insights.preferences')}
          </h3>
          {preferences.categories.length === 0 && preferences.brands.length === 0 ? (
            <p className="text-xs text-text-secondary">{t('crm.ficha.insights.noPreferences')}</p>
          ) : (
            <div className="space-y-3">
              {preferences.categories.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] text-text-muted">
                    {t('crm.ficha.insights.categories')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {preferences.categories.map((item) => (
                      <span
                        key={item.name}
                        className="rounded-full border border-border/70 bg-surface-hover px-2.5 py-1 text-xs font-medium text-text-secondary"
                      >
                        {item.name} · {item.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {preferences.brands.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] text-text-muted">
                    {t('crm.ficha.insights.brands')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {preferences.brands.map((item) => (
                      <span
                        key={item.name}
                        className="rounded-full border border-border/70 bg-surface-hover px-2.5 py-1 text-xs font-medium text-text-secondary"
                      >
                        {item.name} · {item.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-secondary">
            {t('crm.ficha.insights.topProducts')}
          </h3>
          {topProducts.length === 0 ? (
            <p className="text-xs text-text-secondary">{t('crm.ficha.insights.noProducts')}</p>
          ) : (
            <ul className="space-y-1.5">
              {topProducts.map((product) => (
                <li
                  key={`${product.sku}-${product.product}`}
                  className="flex items-center gap-2 rounded-lg border border-border/60 px-2.5 py-1.5"
                >
                  <Package size={14} className="shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-xs text-text-primary">
                    {product.product}
                  </span>
                  <span className="shrink-0 text-[11px] text-text-secondary">
                    ×{product.quantity}
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-text-primary">
                    {formatMoney(product.total, baseCurrency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-secondary">
          {t('crm.ficha.insights.recentOrders')}
        </h3>
        {recentOrders.length === 0 ? (
          <p className="text-xs text-text-secondary">{t('crm.ficha.insights.noOrders')}</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {recentOrders.map((order) => (
              <li key={order.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium text-text-primary">
                  {order.documentNumber}
                </span>
                <span
                  className="shrink-0 text-xs text-text-secondary"
                  title={new Date(order.date).toLocaleString(locale || 'es')}
                >
                  {formatRelativeTime(order.date, locale)}
                </span>
                <span className="shrink-0 text-xs font-semibold text-text-primary">
                  {formatMoney(order.total, order.currency)}
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    statusClass[order.status] ?? 'bg-surface-hover text-text-secondary'
                  }`}
                >
                  {order.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
