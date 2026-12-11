import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { listQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

export interface PurchaseInvoiceTax {
  taxType: string;
  baseImponible: number;
  percentage: number;
  amount: number;
  isWithholding: boolean;
  isCreditFiscal: boolean;
}

export interface PurchaseInvoiceLine {
  id?: string;
  documentLineId: string;
  purchaseOrderLineId: string | null;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discountRate: number | null;
  discountAmount: number;
  lineTotal: number;
  matchedQuantity: number | null;
  productId: string | null;
  warehouseId: string | null;
  unitOfMeasure: string | null;
  note: string | null;
  taxes?: PurchaseInvoiceTax[];
}

export interface PurchaseInvoice {
  id: string;
  documentId: string;
  purchaseOrderId: string;
  vendorId: string;
  status: 'draft' | 'pending' | 'matched' | 'partially_paid' | 'paid' | 'closed' | 'cancelled';
  invoiceNumber: string;
  controlNumber: string | null;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  supplierAcceptedCurrency: boolean;
  supplierCurrencyAcceptedAt: string | null;
  supplierCurrencyAcceptedByUserId: string | null;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  withholdingAmount: number;
  creditFiscalAmount: number;
  total: number;
  paidAmount: number;
  creditedAmount: number;
  supplierTaxIdValue: string | null;
  supplierTaxIdCountry: string | null;
  supplierTaxIdType: string | null;
  supplierFiscalCondition: string | null;
  paymentTerms: string | null;
  matchStatus: 'matched' | 'blocked' | null;
  matchDetails: unknown;
  notes: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines?: PurchaseInvoiceLine[];
}

export interface CreatePurchaseInvoiceInput {
  purchaseOrderId: string;
  invoiceNumber: string;
  controlNumber?: string;
  issueDate: string;
  dueDate?: string;
  currency: string;
  supplierAcceptedCurrency?: boolean;
  baseCurrency?: string;
  subtotal: number;
  taxAmount: number;
  withholdingAmount?: number;
  total: number;
  notes?: string;
  varianceReason?: string;
  lines: Array<{
    documentLineId: string;
    quantity: number;
    unitPrice: number;
    taxRate?: number;
    description?: string;
    productId?: string | null;
    warehouseId?: string | null;
    unitOfMeasure?: string;
    note?: string;
    discountRate?: number;
    discountAmount?: number;
    lineTotal: number;
    taxes?: Array<{
      taxType: string;
      baseImponible: number;
      percentage: number;
      amount: number;
      isWithholding?: boolean;
      isCreditFiscal?: boolean;
    }>;
  }>;
}

export interface PayPurchaseInvoiceInput {
  id: string;
  cashRegisterId?: string;
  bankAccountId?: string;
  amount: number;
  currency: string;
  paymentReference: string;
  paymentMethod: string;
  exchangeRate?: number;
  currencyRateId?: string;
  rateReason?: string;
}

export interface CreditPurchaseInvoiceInput {
  id: string;
  amount: number;
  reason: string;
}

export const PURCHASE_INVOICES_QUERY_KEY = ['purchase-invoices'] as const;

function unwrap<T>(payload: unknown, fallback: T): T {
  const response = payload as { data?: { data?: T; items?: T }; items?: T } | undefined;
  return (
    response?.data?.data ?? response?.data?.items ?? response?.items ?? (payload as T) ?? fallback
  );
}

export function usePurchaseInvoices() {
  return useQuery<PurchaseInvoice[]>({
    queryKey: PURCHASE_INVOICES_QUERY_KEY,
    queryFn: async () => {
      const res = await api.get('/purchasing/invoices');
      return unwrap<PurchaseInvoice[]>(res.data, []);
    },
    ...txQueryOptions(),
    ...listQueryOptions(),
  });
}

export function usePurchaseInvoice(id: string | undefined) {
  return useQuery<PurchaseInvoice>({
    queryKey: [...PURCHASE_INVOICES_QUERY_KEY, id],
    enabled: !!id,
    queryFn: async () => {
      const res = await api.get(`/purchasing/invoices/${id}`);
      return unwrap<PurchaseInvoice>(res.data, {} as PurchaseInvoice);
    },
    ...txQueryOptions(),
  });
}

function useInvalidateInvoice() {
  const queryClient = useQueryClient();
  return (id: string) => {
    void queryClient.invalidateQueries({ queryKey: PURCHASE_INVOICES_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: [...PURCHASE_INVOICES_QUERY_KEY, id] });
    void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    void queryClient.invalidateQueries({ queryKey: ['cash-registers'] });
  };
}

export function useCreatePurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async (input: CreatePurchaseInvoiceInput) => {
      const res = await api.post('/purchasing/invoices', input);
      return res.data;
    },
    onSuccess: (_data, input) => invalidate(input.purchaseOrderId),
  });
}

export function useApprovePurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async ({ id, varianceReason }: { id: string; varianceReason?: string }) => {
      const res = await api.patch(
        `/purchasing/invoices/${id}/approve`,
        varianceReason?.trim() ? { varianceReason: varianceReason.trim() } : {},
      );
      return res.data;
    },
    onSuccess: (_data, input) => invalidate(input.id),
  });
}

export function usePayPurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async ({ id, ...data }: PayPurchaseInvoiceInput) => {
      const res = await api.post(`/purchasing/invoices/${id}/payments`, data);
      return res.data;
    },
    onSuccess: (_data, input) => invalidate(input.id),
  });
}

export function useCreditPurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async ({ id, ...data }: CreditPurchaseInvoiceInput) => {
      const res = await api.post(`/purchasing/invoices/${id}/credits`, data);
      return res.data;
    },
    onSuccess: (_data, input) => invalidate(input.id),
  });
}

export function useClosePurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/purchasing/invoices/${id}/close`);
      return res.data;
    },
    onSuccess: (_data, id) => invalidate(id),
  });
}

export function useCancelPurchaseInvoice() {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const res = await api.patch(`/purchasing/invoices/${id}/cancel`, { reason });
      return res.data;
    },
    onSuccess: (_data, input) => invalidate(input.id),
  });
}

export function invoiceBalance(
  invoice: Pick<PurchaseInvoice, 'total' | 'paidAmount' | 'creditedAmount'>,
): number {
  return (
    Math.round(
      (invoice.total - invoice.paidAmount - invoice.creditedAmount + Number.EPSILON) * 100,
    ) / 100
  );
}
