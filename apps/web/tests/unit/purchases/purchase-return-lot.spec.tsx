import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCreatePurchaseReturn } from '@/modules/purchases/hooks/usePurchaseReturns';
import api from '@/shared/lib/api/client';
import { purchaseReturnSchema } from '@/shared/validation/purchase-return';

vi.mock('@/shared/lib/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const values = {
  orderId: 'order-1',
  purchaseOrderLineId: 'line-1',
  quantity: 2,
  reasonCode: 'damaged',
  reason: 'Daño en recepción',
  total: 20,
  supplierCreditNo: '',
  lotNumber: 'L-1',
  serialNumber: 'S-1',
  expirationDate: '2027-04-20',
};

describe('purchase returns with lot provenance', () => {
  beforeEach(() => vi.resetAllMocks());

  it('validates optional source lot metadata', () => {
    expect(purchaseReturnSchema.parse(values)).toMatchObject({
      lotNumber: 'L-1',
      serialNumber: 'S-1',
      expirationDate: '2027-04-20',
    });
    expect(() => purchaseReturnSchema.parse({ ...values, expirationDate: 'not-a-date' })).toThrow(
      /Fecha de vencimiento inválida/,
    );
  });

  it('sends source lot metadata with the return line', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'return-1' } });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCreatePurchaseReturn(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        orderId: 'order-1',
        reason: 'Daño en recepción',
        reasonCode: 'damaged',
        subtotal: 20,
        taxAmount: 0,
        total: 20,
        lines: [
          {
            productId: 'product-1',
            warehouseId: 'warehouse-1',
            quantity: 2,
            unitPrice: 10,
            lotNumber: 'L-1',
            serialNumber: 'S-1',
            expirationDate: '2027-04-20',
          },
        ],
      }),
    );

    expect(api.post).toHaveBeenCalledWith(
      '/purchasing/orders/order-1/return',
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            lotNumber: 'L-1',
            serialNumber: 'S-1',
            expirationDate: '2027-04-20',
          }),
        ],
      }),
    );
  });
});
