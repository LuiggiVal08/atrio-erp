import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CartView } from '@/modules/sales/components/CartView';
import { ProductSearch } from '@/modules/sales/components/ProductSearch';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));
vi.mock('@/shared/hooks/useReferenceCurrency', () => ({ useReferenceCurrency: () => 'USD' }));
vi.mock('@/modules/sales/store/pos-store', () => ({
  usePOSStore: () => ({
    searchQuery: 'mar',
    setSearchQuery: vi.fn(),
    searchFocused: false,
    setSearchFocused: vi.fn(),
    items: [
      {
        id: 'p1',
        productName: 'Martillo',
        sku: 'M-1',
        quantity: 1,
        unitPrice: 12.5,
        subtotal: 12.5,
      },
    ],
    total: 12.5,
    discountTotal: 0,
    removeItem: vi.fn(),
    updateQuantity: vi.fn(),
  }),
}));
vi.mock('@/modules/sales/hooks/useProductSearch', () => ({
  useProductSearch: () => ({
    data: [{ id: 'p1', name: 'Martillo', sku: 'M-1', price: 12.5 }],
    isLoading: false,
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('legacy POS pricing', () => {
  it('shows catalog prices in the reference currency', async () => {
    render(<ProductSearch onSelect={() => {}} />);
    expect(await screen.findByText('US$ 12.50', {}, { timeout: 1000 })).toBeTruthy();
  });

  it('shows cart lines in the reference currency', () => {
    render(<CartView />);
    expect(screen.getAllByText('US$ 12.50').length).toBeGreaterThan(0);
  });
});
