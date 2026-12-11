import { Download, FileText } from 'lucide-react';
import { useState } from 'react';

import { toastService } from '@/core/services/toast-service';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useRequestExport } from '../hooks/useReports';

type Period = 'weekly' | 'monthly';

function dateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function ReportBanner() {
  const { t } = useTranslation();
  const requestExport = useRequestExport();
  const [period, setPeriod] = useState<Period | null>(null);

  function request(nextPeriod: Period) {
    const now = new Date();
    const from = new Date(now);
    if (nextPeriod === 'weekly') {
      from.setDate(now.getDate() - 6);
    } else {
      from.setDate(1);
    }
    setPeriod(nextPeriod);
    requestExport.mutate(
      {
        reportType: 'SALES',
        format: 'PDF',
        dateFrom: dateInput(from),
        dateTo: dateInput(now),
      },
      {
        onSuccess: () => toastService.success(t('reports.dashboard.reportQueued')),
        onError: () => toastService.error(t('reports.dashboard.reportError')),
        onSettled: () => setPeriod(null),
      },
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-surface-hover p-2 text-text-primary">
          <FileText size={20} aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold text-text-primary">
            {t('reports.dashboard.reportBannerTitle')}
          </p>
          <p className="text-xs text-text-secondary">
            {t('reports.dashboard.reportBannerSubtitle')}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => request('weekly')}
          disabled={requestExport.isPending}
          className="flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-text-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
        >
          <Download size={14} aria-hidden="true" />
          {period === 'weekly' && requestExport.isPending
            ? '…'
            : t('reports.dashboard.reportWeekly')}
        </button>
        <button
          type="button"
          onClick={() => request('monthly')}
          disabled={requestExport.isPending}
          className="flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-on-accent hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
        >
          <Download size={14} aria-hidden="true" />
          {period === 'monthly' && requestExport.isPending
            ? '…'
            : t('reports.dashboard.reportMonthly')}
        </button>
      </div>
    </div>
  );
}
