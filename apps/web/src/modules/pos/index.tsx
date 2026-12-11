import { Route, Routes, Navigate } from 'react-router-dom';

import { SalesHistoryView } from '@/modules/sales/views/SalesHistoryView';
import { SalesReturnListView } from '@/modules/sales/views/SalesReturnListView';

import { PosShell } from './shell/PosShell';
import { PaymentView } from './views/PaymentView';
import { ReceiptView } from './views/ReceiptView';

export function PosModule() {
  return (
    <div className="h-full w-full overflow-hidden">
      <Routes>
        <Route index element={<PosShell />} />
        <Route path="payment" element={<PaymentView />} />
        <Route path="receipt" element={<ReceiptView />} />
        <Route path="returns" element={<SalesReturnListView />} />
        <Route path="orders" element={<SalesHistoryView />} />
        <Route path="*" element={<Navigate to="/pos" replace />} />
      </Routes>
    </div>
  );
}

export default PosModule;
