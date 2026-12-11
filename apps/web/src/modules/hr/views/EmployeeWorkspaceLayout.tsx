import { Building2, Calculator, Clock3, HandCoins, Play, Users } from 'lucide-react';
import { Outlet } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';
import { useTranslation } from '@/shared/hooks/useTranslation';

const sections = [
  { to: '/employees', key: 'hr.employees', icon: Users, end: true },
  { to: '/employees/departments', key: 'hr.departments', icon: Building2 },
  { to: '/employees/concepts', key: 'payroll.tabs.concepts', icon: Calculator },
  { to: '/employees/process', key: 'payroll.tabs.process', icon: Play },
  { to: '/employees/history', key: 'payroll.tabs.history', icon: Clock3 },
  { to: '/employees/loans', key: 'payroll.tabs.loans', icon: HandCoins },
];

export function EmployeeWorkspaceLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-border px-6 pt-4">
        <h1 className="text-lg font-bold text-text-primary">{t('hr.workspaceTitle')}</h1>
        <p className="mt-1 text-xs text-text-secondary">{t('hr.workspaceDescription')}</p>
        <Tabs
          items={sections.map(({ to, key, icon, end }) => ({
            id: to,
            label: t(key),
            icon,
            to,
            end,
          }))}
          size="sm"
          ariaLabel={t('hr.sections')}
          className="mt-4"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}
