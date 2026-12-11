import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SalesHistoryView } from '@/modules/sales/views/SalesHistoryView';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

const invoices = vi.hoisted(() => [
  {
    id: 'inv-1',
    documentId: 'doc-1',
    clientId: 'client-1',
    total: 100,
    currency: 'VES',
    status: 'paid',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'inv-2',
    documentId: 'doc-2',
    clientId: 'client-2',
    total: 50,
    currency: 'VES',
    status: 'paid',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'inv-3',
    documentId: 'doc-3',
    clientId: 'client-1',
    total: 25,
    currency: 'VES',
    status: 'pending_payment',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'inv-4',
    documentId: 'doc-4',
    clientId: 'client-2',
    total: 200,
    currency: 'VES',
    status: 'paid',
    createdAt: new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15).toISOString(),
  },
]);

vi.mock('@/modules/sales/hooks/useSalesInvoices', () => ({
  useSalesInvoices: () => ({
    data: invoices,
    isLoading: false,
    refetch: vi.fn(),
    isFetching: false,
  }),
}));

vi.mock('@/shared/hooks/useClients', () => ({
  useClients: () => ({
    data: [
      { id: 'client-1', legalName: 'Comercial Uno', taxId: 'J-1' },
      { id: 'client-2', legalName: 'Comercial Dos', taxId: 'J-2' },
    ],
  }),
}));

afterEach(cleanup);

function renderView(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <SalesHistoryView />
    </MemoryRouter>,
  );
}

describe('SalesHistoryView', () => {
  it('applies the month and paid filters received from the KPI link', () => {
    renderView('/pos/orders?preset=thisMonth&status=paid');

    expect(screen.getByText('Comercial Uno')).toBeTruthy();
    expect(screen.getByText('Comercial Dos')).toBeTruthy();
    expect(screen.getByText('2 ventas')).toBeTruthy();
    expect(screen.queryByText('DOC-3')).toBeNull();
  });

  it('applies the today preset', () => {
    renderView('/pos/orders?preset=today');

    expect(screen.getByText('3 ventas')).toBeTruthy();
    expect(screen.queryByText('DOC-4')).toBeNull();
  });
});
