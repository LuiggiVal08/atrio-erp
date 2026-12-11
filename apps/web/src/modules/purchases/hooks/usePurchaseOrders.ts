import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { useTenantStore } from '@/core/tenant/store';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import api from '@/shared/lib/api/client';
import { normalizeCurrency } from '@/shared/lib/currency';

export interface PurchaseOrderLineTax {
  taxType: string;
  percentage: number;
  amount: number;
  isWithholding: boolean;
}

export interface PurchaseOrderLine {
  lineId: string;
  description: string;
  productId: string | null;
  warehouseId: string | null;
  quantity: number;
  receivedQuantity: number | null;
  damagedQuantity?: number | null;
  unitPrice: number;
  unitOfMeasure?: string | null;
  conversionFactor?: number;
  priceSource?: 'LIST' | 'MANUAL' | null;
  priceListRevisionId?: string | null;
  discountRate?: number | null;
  discountAmount?: number | null;
  taxRate?: number | null;
  taxAmount?: number | null;
  withholdingAmount?: number | null;
  taxes?: PurchaseOrderLineTax[];
}

export interface PurchaseOrder {
  id: string;
  documentId: string;
  vendorId: string;
  vendorName?: string | null;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  status: string;
  notes?: string;
  expectedDate?: string;
  receivedAt?: string;
  createdAt: string;
  supplierTaxIdValue?: string | null;
  supplierTaxIdCountry?: string | null;
  supplierTaxIdType?: string | null;
  supplierFiscalCondition?: string | null;
  supplierTaxRegime?: string | null;
  paymentTerms?: string | null;
  issueDate?: string;
  supplierQuoteReference?: string | null;
  baseCurrency?: string;
  baseTotal?: number;
  globalDiscountRate?: number;
  globalDiscountAmount?: number;
  withholdingAmount?: number;
  supplierNotes?: string | null;
  internalNotes?: string | null;
  exchangeRate?: number;
  officialRate?: number | null;
  rateVariancePct?: number | null;
  rateSource?: string;
  rateFrozenAt?: string;
  rateReason?: string | null;
  lines?: PurchaseOrderLine[];
}

export interface ReceiptDispatchGuide {
  type: string;
  number: string;
  country: string;
  issuedAt: string;
  note: string;
}

export interface ReceivePurchaseOrderInput {
  id: string;
  operationId: string;
  dispatchGuide?: ReceiptDispatchGuide;
  lines: Array<{
    lineId: string;
    productId: string;
    warehouseId: string;
    quantity: number;
    damagedQuantity?: number;
    unitCost?: number;
    lotNumber?: string;
    serialNumber?: string;
    expirationDate?: string;
  }>;
}

export interface CreatePurchaseOrderInput {
  vendorId: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency?: string;
  status?: 'draft' | 'pending' | 'issued';
  manualRate?: number;
  rateReason?: string;
  notes?: string;
  supplierTaxIdValue?: string;
  supplierTaxIdCountry?: string;
  supplierTaxIdType?: string;
  supplierFiscalCondition?: string;
  supplierTaxRegime?: string;
  paymentTerms?: string;
  issueDate?: string;
  supplierQuoteReference?: string;
  baseCurrency?: string;
  baseTotal?: number;
  globalDiscountRate?: number;
  globalDiscountAmount?: number;
  withholdingAmount?: number;
  supplierNotes?: string;
  internalNotes?: string;
  expectedDate?: string;
  lines?: Array<{
    productId: string;
    warehouseId: string;
    quantity: number;
    unitCost: number;
    taxRate?: number;
    discountRate?: number;
    description?: string;
    unitOfMeasure?: string;
    conversionFactor?: number;
    priceSource?: 'LIST' | 'MANUAL';
    priceListRevisionId?: string;
    note?: string;
    taxes?: Array<{
      taxType: string;
      percentage: number;
      isWithholding?: boolean;
      base?: 'LINE' | 'IVA';
    }>;
  }>;
}

export interface UpdatePurchaseOrderInput {
  vendorId?: string;
  subtotal?: number;
  taxAmount?: number;
  total?: number;
  currency?: string;
  notes?: string;
  expectedDate?: string;
  status?: string;
  supplierTaxIdValue?: string;
  supplierTaxIdCountry?: string;
  supplierTaxIdType?: string;
  supplierFiscalCondition?: string;
  supplierTaxRegime?: string;
  paymentTerms?: string;
  issueDate?: string;
  supplierQuoteReference?: string;
  baseCurrency?: string;
  baseTotal?: number;
  globalDiscountRate?: number;
  globalDiscountAmount?: number;
  withholdingAmount?: number;
  supplierNotes?: string;
  internalNotes?: string;
}

export function usePurchaseOrders() {
  return useQuery<PurchaseOrder[]>({
    queryKey: ['purchase-orders'],
    queryFn: async () => {
      const res = await api.get('/purchasing/orders');
      return res.data?.data || res.data?.items || res.data || [];
    },
  });
}

export function usePurchaseOrder(id: string | undefined) {
  return useQuery<PurchaseOrder>({
    queryKey: ['purchase-orders', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await api.get(`/purchasing/orders/${id}`);
      return res.data?.data || res.data;
    },
  });
}

export function useCreatePurchaseOrder() {
  const queryClient = useQueryClient();
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  const currency = normalizeCurrency(tenant?.baseCurrency);

  return useMutation({
    mutationFn: async (input: CreatePurchaseOrderInput) => {
      const res = await api.post('/purchasing/orders', {
        ...input,
        currency: input.currency ?? currency,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}

export function useUpdatePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...data }: { id: string } & UpdatePurchaseOrderInput) => {
      const res = await api.patch(`/purchasing/orders/${id}`, data);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders', variables.id] });
    },
  });
}

export function useDeletePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/purchasing/orders/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}

export function useApprovePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/purchasing/orders/${id}/approve`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}

export function useMarkPurchaseOrderInTransit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/purchasing/orders/${id}/in-transit`);
      return res.data;
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders', id] });
    },
  });
}

export function useReceivePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, operationId, dispatchGuide, lines }: ReceivePurchaseOrderInput) => {
      const res = await api.patch(`/purchasing/orders/${id}/receive`, {
        operationId,
        ...(dispatchGuide ? { dispatchGuide } : {}),
        lines,
      });
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['stock-history'] });
      queryClient.invalidateQueries({ queryKey: ['reorder-points'] });
    },
  });
}

export function useCompleteReceivePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/purchasing/orders/${id}/receive/complete`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}

export function useUpdatePurchaseOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await api.patch(`/purchasing/orders/${id}/status`, { status });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}
