import { StatusPill } from '@/core/components/StatusPill';
import { useTranslation } from '@/shared/hooks/useTranslation';

const toneByStatus = {
  PAID: 'success',
  OVERDUE: 'error',
  PENDING: 'warning',
} as const;

export function ServiceStatusPill({ status }: { status: 'PENDING' | 'OVERDUE' | 'PAID' }) {
  const { t } = useTranslation();
  return (
    <StatusPill tone={toneByStatus[status]} dot>
      {t(`services.${status.toLowerCase()}`)}
    </StatusPill>
  );
}

