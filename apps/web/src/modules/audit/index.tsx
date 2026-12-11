import { Routes, Route } from 'react-router-dom';

import { SystemAuditLogsView } from './views/SystemAuditLogsView';

export function AuditModule() {
  return (
    <Routes>
      <Route index element={<SystemAuditLogsView />} />
      <Route path="logs" element={<SystemAuditLogsView />} />
      <Route path="*" element={<SystemAuditLogsView />} />
    </Routes>
  );
}

export default AuditModule;
