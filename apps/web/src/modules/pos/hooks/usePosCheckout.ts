import { useMutation } from '@tanstack/react-query';

import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

import { checkoutPos, type CheckoutInput } from '../lib/checkout-api';

export type {
  ChangeLineInput,
  CheckoutInput,
  CheckoutResult,
  PaymentAllocationInput,
} from '../lib/checkout-api';

export function usePosCheckout() {
  const baseCurrency = useBaseCurrency();
  return useMutation({
    mutationFn: async (input: CheckoutInput) => checkoutPos(input, baseCurrency),
  });
}
