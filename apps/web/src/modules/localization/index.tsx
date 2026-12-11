import { Navigate, Outlet, Route, Routes } from 'react-router-dom';

import { Tabs } from '@/core/components/Tabs';
import { CurrencyRateListView } from '@/modules/localization/views/CurrencyRateListView';
import { FiscalConfigView } from '@/modules/localization/views/FiscalConfigView';
import { useTranslation } from '@/shared/hooks/useTranslation';

export function LocalizationModule() {
  return (
    <Routes>
      <Route element={<LocalizationLayout />}>
        <Route index element={<Navigate to="taxes" replace />} />
        <Route path="taxes" element={<FiscalConfigView />} />
        <Route path="currency-rates" element={<CurrencyRateListView />} />
        <Route path="*" element={<Navigate to="/localization/taxes" replace />} />
      </Route>
    </Routes>
  );
}

function LocalizationLayout() {
  const { t } = useTranslation();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs
        items={[
          { id: 'taxes', to: '/localization/taxes', end: true, label: t('localization.taxes') },
          {
            id: 'currency-rates',
            to: '/localization/currency-rates',
            end: true,
            label: t('localization.currencyRates'),
          },
        ]}
        size="sm"
        ariaLabel={t('localization.title')}
        className="shrink-0 px-6"
      />
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}

export default LocalizationModule;
