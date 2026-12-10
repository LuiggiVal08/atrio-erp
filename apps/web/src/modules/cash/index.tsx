import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { Wallet, Landmark, CreditCard, ClipboardCheck } from 'lucide-react';
import { Tabs } from '@/core/components/Tabs';
import { CashAuditView } from './views/CashAuditView';
import { CashRegisterListView } from './views/CashRegisterListView';
import { CashSessionView } from './views/CashSessionView';
import { CashReportView } from './views/CashReportView';
import { PaymentMethodListView } from './views/PaymentMethodListView';
import { BankAccountListView } from './views/BankAccountListView';

export function CashModule() {
  return (
    <Routes>
      <Route element={<CashLayout />}>
        <Route index element={<CashAuditView />} />

        <Route path="registers" element={<CashRegisterListView />} />

        <Route path="sessions/:sessionId" element={<CashSessionView />} />
        <Route path="reports/:reportId" element={<CashReportView />} />
        <Route path="payment-methods" element={<PaymentMethodListView />} />
        <Route path="bank-accounts" element={<BankAccountListView />} />
      </Route>
      <Route path="*" element={<Navigate to="/cash" replace />} />
    </Routes>
  );
}

function CashLayout() {
  const sections = [
    { to: '/cash', label: 'Arqueo', icon: ClipboardCheck, end: true },
    { to: '/cash/registers', label: 'Cajas', icon: Wallet, end: false },
    { to: '/cash/payment-methods', label: 'Métodos de pago', icon: CreditCard, end: false },
    { to: '/cash/bank-accounts', label: 'Cuentas bancarias', icon: Landmark, end: false },
  ];

  return (
    <div className="flex h-full flex-col">
      <Tabs
        items={sections.map(({ to, label, icon, end }) => ({ id: to, to, end, label, icon }))}
        size="sm"
        ariaLabel="Secciones de caja"
        className="shrink-0 px-6"
      />
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}

export default CashModule;
