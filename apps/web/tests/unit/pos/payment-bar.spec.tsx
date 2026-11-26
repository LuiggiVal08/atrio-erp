import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/hooks/useReferenceCurrency', () => ({ useReferenceCurrency: () => 'USD' }));

import { PaymentBar } from '@/modules/pos/shell/PosShell';

afterEach(cleanup);

describe('POS payment bar', () => {
  it('shows the cart total in the reference currency', () => {
    render(<PaymentBar onPay={vi.fn()} cartCount={1} total={14.5} isProcessing={false} />);
    expect(screen.getByText('US$ 14.50')).toBeTruthy();
  });
});
