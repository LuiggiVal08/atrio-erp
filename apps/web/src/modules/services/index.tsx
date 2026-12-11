import { Navigate, Route, Routes } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { BillsView } from './views/BillsView';
import { DebtsView } from './views/DebtsView';
import { QuickPaymentView } from './views/QuickPaymentView';
import { ServicesView } from './views/ServicesView';

const tabs = [
  { path: '/services', key: 'services.overview', shortKey: 'services.overviewShort' },
  { path: '/services/bills', key: 'services.bills', shortKey: 'services.billsShort' },
  { path: '/services/catalog', key: 'services.catalog', shortKey: 'services.catalogShort' },
  { path: '/services/quick-pay', key: 'services.quickPay', shortKey: 'services.quickPayShort' },
];

export function ServicesModule() {
  const { t } = useTranslation();

  return (
    <div className="flex h-full flex-col">
      <Tabs
        items={tabs.map((tab) => ({
          id: tab.path,
          to: tab.path,
          end: tab.path === '/services',
          label: (
            <>
              <span className="sm:hidden">{t(tab.shortKey)}</span>
              <span className="hidden sm:inline">{t(tab.key)}</span>
            </>
          ),
        }))}
        ariaLabel={t('services.title')}
        className="pl-4 pr-4 sm:pl-6 sm:pr-12"
      />
      <div className="min-h-0 flex-1">
        <Routes>
          <Route path="/" element={<DebtsView />} />
          <Route path="/bills" element={<BillsView />} />
          <Route path="/catalog" element={<ServicesView />} />
          <Route path="/quick-pay" element={<QuickPaymentView />} />
          <Route path="*" element={<Navigate to="/services" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default ServicesModule;
