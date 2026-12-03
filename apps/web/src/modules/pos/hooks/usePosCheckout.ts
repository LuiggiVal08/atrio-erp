import { useMutation } from '@tanstack/react-query';
import api from '@/shared/lib/api/client';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { CHANGE_ROUNDING_MODE } from '../lib/payment';

export interface PaymentAllocationInput {
  method: string;
  amount: number;
  currency: string;
  exchangeRate?: number;
  currencyRateId?: string;
  paymentMethodId?: string;
  destinationType?: 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'WALLET';
  destinationId?: string;
  rateReason?: string;
  bankName?: string;
  reference?: string;
  details?: string;
  receivedAmount?: number;
  denominationBreakdown?: Record<string, number>;
}

export interface ChangeLineInput {
  currency: string;
  amount: number;
  denominationBreakdown?: Record<string, number>;
  acceptedByCustomer?: boolean;
  availabilityConfirmed?: boolean;
}

export interface CheckoutInput {
  cashRegisterId: string;
  customerId: string | null;
  currency?: string;
  changeCurrency?: string;
  changeLines?: ChangeLineInput[];
  allocations: PaymentAllocationInput[];
  items: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
    warehouseId?: string;
  }>;
}

export interface CheckoutResult {
  id: string;
  change: number;
  total: number;
  surchargeTotal: number;
  grandTotal: number;
  changeCurrency: string;
  documentId: string;
}

const round6 = (value: number) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;

export function usePosCheckout() {
  const baseCurrency = useBaseCurrency();
  return useMutation({
    mutationFn: async (input: CheckoutInput) => {
      const changeLines = input.changeLines?.filter(
        (line) => line.amount > 0
          && Object.values(line.denominationBreakdown ?? {}).some((quantity) => quantity > 0),
      ) ?? [];
      const subtotal = input.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
      const taxAmount = subtotal * 0.16;
      const total = subtotal + taxAmount;
      const amountReceived = input.allocations.reduce(
        (sum, allocation) => sum + allocation.amount * (allocation.exchangeRate ?? 1),
        0,
      );

      const res = await api.post('/pos/quick-sale', {
        clientId: input.customerId ?? undefined,
        cashRegisterId: input.cashRegisterId,
        subtotal,
        taxAmount,
        total,
        currency: input.currency ?? baseCurrency,
        changeCurrency: input.changeCurrency ?? input.currency ?? baseCurrency,
        changeLines: changeLines.length > 0
          ? changeLines.map((line) => ({
            currency: line.currency,
            amount: round6(line.amount),
            denominationBreakdown: line.denominationBreakdown,
            acceptedByCustomer: line.acceptedByCustomer,
          }))
          : undefined,
        changeRoundingMode: changeLines.length > 0 ? CHANGE_ROUNDING_MODE : undefined,
        changeAvailabilityConfirmed: changeLines.length > 0
          ? changeLines[0]?.availabilityConfirmed === true
          : undefined,
        paymentMethod: input.allocations[0]?.method ?? 'cash',
        paymentAllocations: input.allocations,
        items: input.items,
      });
      const serverChange = Number(res.data?.change);
      const serverChangeAmount = Number(res.data?.changeAmount);
      const serverChangeCurrency = String(res.data?.changeCurrency ?? input.changeCurrency ?? input.currency ?? baseCurrency);
      const rawSurcharge = Number(res.data?.surchargeTotal);
      const surchargeTotal = Number.isFinite(rawSurcharge) ? rawSurcharge : 0;
      const rawGrandTotal = Number(res.data?.grandTotal);
      const grandTotal = Number.isFinite(rawGrandTotal) ? rawGrandTotal : total + surchargeTotal;
      return {
        id: res.data?.orderId ?? crypto.randomUUID(),
        change: Number.isFinite(serverChangeAmount)
          ? serverChangeAmount
          : Number.isFinite(serverChange)
            ? serverChange
            : Math.max(0, amountReceived - grandTotal),
        total: grandTotal,
        surchargeTotal,
        grandTotal,
        changeCurrency: serverChangeCurrency,
        documentId: res.data?.documentId ?? '',
      } satisfies CheckoutResult;
    },
  });
}
