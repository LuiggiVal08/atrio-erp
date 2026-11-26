import { useTranslation } from '@/shared/hooks/useTranslation';

export function ServiceStatusPill({ status }: { status: 'PENDING' | 'OVERDUE' | 'PAID' }) {
  const { t } = useTranslation();
  const className = {
    PAID: 'bg-success/10 text-success',
    OVERDUE: 'bg-danger/10 text-danger',
    PENDING: 'bg-warning/10 text-warning',
  }[status];

  return (
    <span className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${className}`}>
      {t(`services.${status.toLowerCase()}`)}
    </span>
  );
}
