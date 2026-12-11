import { FilePlus2, LayoutList, Receipt, Zap } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useTranslation } from '@/shared/hooks/useTranslation';

interface NavigationButtonProps {
  to: string;
  label: string;
  icon: ReactNode;
  primary?: boolean;
}

function NavigationButton({ to, label, icon, primary = false }: NavigationButtonProps) {
  const stop = (event: MouseEvent<HTMLAnchorElement>) => event.stopPropagation();
  return (
    <Link
      to={to}
      onClick={stop}
      title={label}
      className={
        primary
          ? 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover'
          : 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary'
      }
    >
      {icon}
      {label}
    </Link>
  );
}

export function NewBillButton({ serviceId }: { serviceId?: string }) {
  const { t } = useTranslation();
  const params = new URLSearchParams({ focus: 'bill' });
  if (serviceId) params.set('service', serviceId);
  return (
    <NavigationButton
      to={`/services/catalog?${params.toString()}`}
      label={t('services.newBill')}
      icon={<FilePlus2 size={14} aria-hidden="true" />}
      primary
    />
  );
}

export function QuickPayButton() {
  const { t } = useTranslation();
  return (
    <NavigationButton
      to="/services/quick-pay"
      label={t('services.quickPay')}
      icon={<Zap size={14} aria-hidden="true" />}
    />
  );
}

export function CatalogButton() {
  const { t } = useTranslation();
  return (
    <NavigationButton
      to="/services/catalog"
      label={t('services.catalog')}
      icon={<LayoutList size={14} aria-hidden="true" />}
    />
  );
}

export function NewServiceButton() {
  const { t } = useTranslation();
  return (
    <NavigationButton
      to="/services/catalog?focus=service"
      label={t('services.newService')}
      icon={<FilePlus2 size={14} aria-hidden="true" />}
      primary
    />
  );
}

export function BillsButton({ serviceId }: { serviceId?: string }) {
  const { t } = useTranslation();
  return (
    <NavigationButton
      to={serviceId ? `/services/bills?service=${serviceId}` : '/services/bills'}
      label={t('services.viewBills')}
      icon={<Receipt size={14} aria-hidden="true" />}
    />
  );
}
