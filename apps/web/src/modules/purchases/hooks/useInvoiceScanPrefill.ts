import { useQuery } from '@tanstack/react-query';

import api from '@/shared/lib/api/client';

export interface InvoiceScanPrefillLine {
  productId?: string;
  quantity: number;
  unitCost: number;
  description?: string;
  unitOfMeasure?: string;
  taxRate?: number;
  discountRate?: number;
  conversionFactor?: number;
  priceSource?: 'MANUAL' | 'LIST';
}
export interface InvoiceScanPrefill {
  scan: {
    id: string;
    status: string;
    sourceType?: string;
    confidence?: number | null;
    appliedDocumentId?: string | null;
  };
  supplier: {
    name?: string | null;
    taxId?: string | null;
    taxIdType?: string | null;
    country?: string | null;
    matchedPartnerId?: string | null;
    matchScore?: number | null;
  };
  invoice: {
    invoiceNumber?: string | null;
    issueDate?: string | null;
    dueDate?: string | null;
    currency?: string | null;
  };
  purchaseOrder: {
    vendorId?: string;
    subtotal?: number;
    taxAmount?: number;
    total?: number;
    currency?: string;
    issueDate?: string;
    supplierQuoteReference?: string;
    supplierTaxIdValue?: string;
    supplierTaxIdType?: string;
    supplierTaxIdCountry?: string;
    supplierNotes?: string;
    lines?: InvoiceScanPrefillLine[];
  };
  warnings?: string[];
}

export function useInvoiceScanPrefill(scanId: string | null | undefined) {
  return useQuery({
    queryKey: ['invoice-scan-prefill', scanId],
    queryFn: async () => {
      const { data } = await api.get<InvoiceScanPrefill>(
        `/invoice-ingestion/scans/${scanId}/prefill`,
      );
      return data;
    },
    enabled: !!scanId,
    staleTime: 60_000,
    retry: false,
  });
}
