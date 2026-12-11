import { useEffect, useState } from 'react';

import { Modal } from '@/core/components/Modal';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import {
  DEFAULT_DASHBOARD_KPIS,
  KPI_CATALOG,
  MAX_DASHBOARD_KPIS,
  type DashboardKpiFinancial,
  type DashboardKpiSummary,
  type KpiId,
} from '../lib/dashboard-kpis';

interface KpiConfiguratorModalProps {
  open: boolean;
  selectedKpis: KpiId[];
  summary?: DashboardKpiSummary;
  financial?: DashboardKpiFinancial;
  onSave: (kpis: KpiId[]) => void;
  onReset?: () => void;
  onClose: () => void;
}

export function KpiConfiguratorModal({
  open,
  selectedKpis,
  summary,
  financial,
  onSave,
  onReset,
  onClose,
}: KpiConfiguratorModalProps) {
  const { t } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const [draft, setDraft] = useState<KpiId[]>(selectedKpis);

  useEffect(() => {
    if (open) setDraft(selectedKpis);
  }, [open, selectedKpis]);

  function toggle(id: KpiId) {
    setDraft((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_DASHBOARD_KPIS) return current;
      return [...current, id];
    });
  }

  function handleReset() {
    setDraft([...DEFAULT_DASHBOARD_KPIS]);
    onReset?.();
  }

  const atLimit = draft.length >= MAX_DASHBOARD_KPIS;

  return (
    <Modal open={open} onClose={onClose} title={t('reports.dashboard.kpiConfigTitle')} size="md">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm text-text-secondary">
            {t('reports.dashboard.kpiConfigDescription')}
          </p>
          <span
            aria-live="polite"
            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums ${
              atLimit
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-border bg-surface-hover text-text-secondary'
            }`}
          >
            {draft.length} / {MAX_DASHBOARD_KPIS}
          </span>
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          {KPI_CATALOG.map((kpi) => {
            const checked = draft.includes(kpi.id);
            const disabled = !checked && atLimit;
            const Icon = kpi.icon;
            const value = kpi.value(summary, financial);
            const label = t(kpi.labelKey);

            return (
              <label
                key={kpi.id}
                className={`flex min-h-12 items-center gap-2.5 rounded-xl border p-2.5 transition-colors ${
                  checked ? 'border-accent/50 bg-accent/5' : 'border-border bg-surface'
                } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-surface-hover'}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(kpi.id)}
                  aria-label={label}
                  className="size-4 shrink-0 rounded border-border text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
                <span className="shrink-0 rounded-lg bg-surface-hover p-1.5 text-text-secondary">
                  <Icon size={14} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                  {label}
                </span>
                <span className="shrink-0 font-mono text-xs tabular-nums text-text-secondary">
                  {kpi.format === 'currency'
                    ? formatMoney(value, baseCurrency)
                    : Math.round(value).toLocaleString('es-VE')}
                </span>
              </label>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          {onReset && (
            <button
              type="button"
              onClick={handleReset}
              className="mr-auto min-h-9 rounded-lg px-3 py-1.5 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {t('common.reset')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            disabled={draft.length === 0}
            className="min-h-9 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
