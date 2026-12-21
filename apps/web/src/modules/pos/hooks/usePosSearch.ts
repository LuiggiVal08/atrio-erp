import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  usePricingCurrency,
  type PricingCurrency,
} from '@/modules/localization/hooks/useCurrencyConfig';
import { useCurrencyRates, type CurrencyRate } from '@/modules/localization/hooks/useCurrencyRates';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import api from '@/shared/lib/api/client';
import { normalizeCurrency } from '@/shared/lib/currency';

export type ProductInventoryBehavior = 'RESALE' | 'INPUT' | 'ELABORATED' | 'SERVICE';

export interface ProductHit {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  price: number;
  basePrice?: number;
  currency?: string;
  catalogRate?: number;
  stock: number;
  inventoryBehavior: ProductInventoryBehavior;
  blockOnNoStock: boolean;
  taxRate: number;
  imageUrl?: string | null;
  imageStorageKey?: string | null;
}

export interface CustomerHit {
  id: string;
  name: string;
  legalName?: string;
  taxId: string;
  documentId: string;
  email: string;
}

interface RawCustomer {
  id: string;
  name?: string | null;
  businessName?: string | null;
  legalName?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  secondLastName?: string | null;
  taxId?: string | null;
  rif?: string | null;
  documentId?: string | null;
  email?: string | null;
}

const normalize = (value: string | null | undefined) =>
  (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function toCustomerHit(customer: RawCustomer): CustomerHit {
  const name =
    [customer.firstName, customer.middleName, customer.lastName, customer.secondLastName]
      .filter((part): part is string => Boolean(part?.trim()))
      .map((part) => part.trim())
      .join(' ') ||
    customer.legalName ||
    customer.businessName ||
    customer.name ||
    '';

  return {
    id: customer.id,
    name,
    legalName: customer.legalName ?? customer.businessName ?? customer.name ?? '',
    taxId: customer.taxId || customer.rif || '',
    documentId: customer.documentId || '',
    email: customer.email || '',
  };
}

export const customerDisplayName = (
  customer: Pick<CustomerHit, 'name' | 'taxId'> & Partial<Pick<CustomerHit, 'documentId'>>,
) => [customer.taxId || customer.documentId, customer.name].filter(Boolean).join(' · ');

export function rankCustomers(customers: CustomerHit[], query: string): CustomerHit[] {
  const raw = query.trim();
  if (raw.length < 2) return [];

  const terms = raw.split(/\s+/).filter(Boolean).map(normalize);
  const seen = new Set<string>();
  const ranked: CustomerHit[] = [];

  for (const customer of customers) {
    if (seen.has(customer.id)) continue;
    const haystack = normalize(
      [customer.name, customer.legalName, customer.taxId, customer.documentId]
        .filter(Boolean)
        .join(' '),
    );
    if (!terms.every((term) => haystack.includes(term))) continue;
    seen.add(customer.id);
    ranked.push(customer);
  }

  return ranked;
}

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function resolveCatalogRate(
  rates: CurrencyRate[],
  referenceCurrency: string,
  baseCurrency: string,
): number | null {
  const reference = normalizeCurrency(referenceCurrency);
  const base = normalizeCurrency(baseCurrency);
  if (reference === base) return 1;

  for (const item of rates) {
    const from = normalizeCurrency(item.fromCurrency);
    const to = normalizeCurrency(item.toCurrency);
    const value = Number(item.rate);
    if (!(value > 0)) continue;
    if (from === reference && to === base) return value;
    if (from === base && to === reference) return 1 / value;
  }
  return null;
}

export function toProductHit(raw: any, pricing?: PricingCurrency, catalogRate = 1): ProductHit {
  const referencePrice = Number(raw.unitPrice ?? raw.price ?? 0);
  const currency = normalizeCurrency(pricing?.currency, 'VES');
  const baseCurrency = normalizeCurrency(pricing?.baseCurrency, 'VES');
  const showBaseEquivalent = currency !== baseCurrency && catalogRate !== 1;

  return {
    id: raw.id,
    name: raw.name,
    sku: raw.sku ?? '',
    barcode: raw.barcode ?? '',
    price: roundMoney(referencePrice),
    currency,
    ...(showBaseEquivalent
      ? { basePrice: roundMoney(referencePrice * catalogRate), catalogRate }
      : {}),
    stock: Number(raw.stock ?? 0),
    inventoryBehavior: raw.inventoryBehavior ?? (raw.isService ? 'SERVICE' : 'RESALE'),
    blockOnNoStock: raw.blockOnNoStock ?? true,
    taxRate: Number(raw.taxRate ?? 0),
    imageUrl: raw.imageUrl ?? null,
    imageStorageKey: raw.imageStorageKey ?? null,
  };
}

export function useProductSearch(query: string, warehouseId?: string) {
  const pricingQuery = usePricingCurrency();
  const ratesQuery = useCurrencyRates();
  const tenantBaseCurrency = useBaseCurrency();
  const pricing = pricingQuery.data;
  const baseCurrency = normalizeCurrency(pricing?.baseCurrency, tenantBaseCurrency);
  const currency = normalizeCurrency(pricing?.currency, baseCurrency);
  const resolvedRate = useMemo(
    () => resolveCatalogRate(ratesQuery.data ?? [], currency, baseCurrency),
    [ratesQuery.data, currency, baseCurrency],
  );
  const catalogRate = resolvedRate ?? 1;

  return useQuery<ProductHit[]>({
    queryKey: ['pos-product-search', query, currency, catalogRate, warehouseId],
    queryFn: async () => {
      if (!query || query.length < 1) return [];
      const params = new URLSearchParams({ search: query, limit: '20', sellableOnly: 'true' });
      if (warehouseId) params.append('warehouseId', warehouseId);
      const res = await api.get(`/inventory/products?${params}`);
      const products = res.data?.data || res.data?.items || res.data || [];
      return products.map((p: any) => toProductHit(p, pricing, catalogRate));
    },
    enabled: query.length >= 1 && resolvedRate !== null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

export function useCustomerSearch(query: string) {
  const catalog = useQuery<CustomerHit[]>({
    queryKey: ['pos-customer-search-catalog'],
    queryFn: async () => {
      const params = new URLSearchParams({ page: '1', pageSize: '200' });
      const res = await api.get(`/client-vendor/clients?${params}`);
      const clients = res.data?.data || res.data?.items || res.data || [];
      return clients.map((client: RawCustomer) => toCustomerHit(client));
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const data = useMemo(() => rankCustomers(catalog.data ?? [], query), [catalog.data, query]);

  return { ...catalog, data };
}
