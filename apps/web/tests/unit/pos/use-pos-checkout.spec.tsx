import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usePosCheckout } from '@/modules/pos/hooks/usePosCheckout';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({ default: { post: vi.fn() } }));
vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

const post = api.post as ReturnType<typeof vi.fn>;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);

describe('usePosCheckout change rounding contract', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({
      data: {
        orderId: 'order-1',
        documentId: 'doc-1',
        change: 20,
        changeAmount: 20,
        changeCurrency: 'VES',
        surchargeTotal: 0,
        grandTotal: 100,
      },
    });
  });

  it('sends the opt-in rounding mode once and strips availabilityConfirmed from change lines', async () => {
    const { result } = renderHook(() => usePosCheckout(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        cashRegisterId: 'register-1',
        customerId: null,
        currency: 'VES',
        changeCurrency: 'VES',
        changeLines: [
          {
            currency: 'VES',
            amount: 21.09,
            denominationBreakdown: { 10: 2 },
            acceptedByCustomer: true,
            availabilityConfirmed: true,
          },
        ],
        allocations: [{ method: 'cash', amount: 121.09, currency: 'VES', exchangeRate: 1 }],
        items: [{ productId: 'product-1', quantity: 1, unitPrice: 100 }],
      });
    });

    expect(post).toHaveBeenCalledWith(
      '/pos/quick-sale',
      expect.objectContaining({
        changeRoundingMode: 'COMBINE_AVAILABLE_DENOMINATIONS',
        changeAvailabilityConfirmed: true,
        changeLines: [
          {
            currency: 'VES',
            amount: 21.09,
            denominationBreakdown: { 10: 2 },
            acceptedByCustomer: true,
          },
        ],
      }),
    );
  });

  it('drops empty change lines before calling the API', async () => {
    const { result } = renderHook(() => usePosCheckout(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        cashRegisterId: 'register-1',
        customerId: null,
        currency: 'VES',
        changeLines: [
          { currency: 'VES', amount: 0, denominationBreakdown: {} },
          { currency: 'USD', amount: 1.025, denominationBreakdown: { 1: 1 } },
        ],
        allocations: [{ method: 'cash', amount: 140, currency: 'VES', exchangeRate: 1 }],
        items: [{ productId: 'product-1', quantity: 1, unitPrice: 100 }],
      });
    });

    expect(post).toHaveBeenCalledWith(
      '/pos/quick-sale',
      expect.objectContaining({
        changeLines: [
          {
            currency: 'USD',
            amount: 1.025,
            denominationBreakdown: { 1: 1 },
            acceptedByCustomer: undefined,
          },
        ],
        changeRoundingMode: 'COMBINE_AVAILABLE_DENOMINATIONS',
      }),
    );
  });

  it('omits rounding fields when the sale has no detailed change lines', async () => {
    const { result } = renderHook(() => usePosCheckout(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        cashRegisterId: 'register-1',
        customerId: null,
        currency: 'VES',
        allocations: [{ method: 'cash', amount: 100, currency: 'VES', exchangeRate: 1 }],
        items: [{ productId: 'product-1', quantity: 1, unitPrice: 86.2069 }],
      });
    });

    expect(post).toHaveBeenCalledWith(
      '/pos/quick-sale',
      expect.objectContaining({
        changeLines: undefined,
        changeRoundingMode: undefined,
        changeAvailabilityConfirmed: undefined,
      }),
    );
  });
});
