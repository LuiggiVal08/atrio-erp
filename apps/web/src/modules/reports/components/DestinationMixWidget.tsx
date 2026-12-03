import { useAuthStore } from '@/core/auth/store';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { DestinationMixChart } from '@/modules/cash/components/DestinationMixChart';
import { useDestinationSummary } from '@/modules/cash/hooks/useDestinationSummary';
import { useReportsStore } from '../store/reports-store';

export function DestinationMixWidget() {
  const { t } = useTranslation();
  const dateRange = useReportsStore((state) => state.dateRange);
  const enabledModules = useAuthStore((state) => state.user?.enabledModules ?? []);
  const hasCashPayments = enabledModules.includes('cash-payments');
  const { data, isPending, isFetching } = useDestinationSummary(
    dateRange.from,
    dateRange.to,
    { enabled: hasCashPayments },
  );

  if (!hasCashPayments) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center text-center text-sm text-text-secondary">
        {t('reports.dashboard.destinationMixUnavailable')}
      </div>
    );
  }

  return (
    <DestinationMixChart
      data={data}
      isLoading={isPending}
      isFetching={isFetching && !isPending}
      heightClass="h-56"
    />
  );
}
