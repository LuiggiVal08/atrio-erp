import { Navigate, Route, Routes, useParams } from 'react-router-dom';

import type { ThirdPartyKind } from '@/modules/client-vendor/hooks/useFichaTercero';
import { ClientListView } from '@/modules/client-vendor/views/ClientListView';
import { FichaTerceroView } from '@/modules/client-vendor/views/FichaTerceroView';
import { VendorListView } from '@/modules/client-vendor/views/VendorListView';

export function ClientsModule() {
  return (
    <Routes>
      <Route index element={<ClientListView />} />
      <Route path=":id" element={<ThirdPartyDetailRoute kind="client" />} />
      <Route path="*" element={<Navigate to="/clients" replace />} />
    </Routes>
  );
}

export function VendorsModule() {
  return (
    <Routes>
      <Route index element={<VendorListView />} />
      <Route path=":id" element={<ThirdPartyDetailRoute kind="vendor" />} />
      <Route path="*" element={<Navigate to="/vendors" replace />} />
    </Routes>
  );
}

function ThirdPartyDetailRoute({ kind }: { kind: ThirdPartyKind }) {
  const { id } = useParams<{ id: string }>();

  if (!id) {
    return <Navigate to={kind === 'vendor' ? '/vendors' : '/clients'} replace />;
  }

  return <FichaTerceroView id={id} kind={kind} />;
}
