import { BarChart3, History, Clock } from 'lucide-react';
import { Routes, Route, Navigate } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';

import { DashboardView } from './views/DashboardView';
import { ReportDefinitionsView } from './views/ReportDefinitionsView';
import { ReportHistoryView } from './views/ReportHistoryView';

const tabs = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3, path: '/reports/dashboard' },
  { id: 'history', label: 'Historial', icon: History, path: '/reports/history' },
  { id: 'definitions', label: 'Programados', icon: Clock, path: '/reports/definitions' },
];

export function ReportsModule() {
  return (
    <div className="flex h-full flex-col">
      <Tabs
        items={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon,
          to: tab.path,
        }))}
        size="sm"
        ariaLabel="Reports"
        className="shrink-0 px-6"
      />
      <div className="flex-1 overflow-auto">
        <Routes>
          <Route path="dashboard" element={<DashboardView />} />
          <Route path="history" element={<ReportHistoryView />} />
          <Route path="definitions" element={<ReportDefinitionsView />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default ReportsModule;
