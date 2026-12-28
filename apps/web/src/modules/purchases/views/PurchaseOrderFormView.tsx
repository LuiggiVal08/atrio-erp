import { Switch } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { ShoppingCart, X } from 'lucide-react';
import {
  useState,
  useRef,
  useEffect,
  useDeferredValue,
  useMemo,
  useCallback,
  useId,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Modal } from '@/core/components/Modal';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { Skeleton } from '@/core/components/Skeleton';
import { toastService } from '@/core/services/toast-service';
import { t as i18nT } from '@/i18n/i18n';
import { useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { useLowStock } from '@/modules/inventory/hooks/useReorderPoints';
import { useDefaultWarehouse, useWarehouses } from '@/modules/inventory/hooks/useWarehouses';
import type { InventoryProduct } from '@/modules/inventory/store/inventory-store';
import { useTenantCurrencies } from '@/modules/localization/hooks/useCurrencyConfig';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useTaxes, type Tax } from '@/modules/localization/hooks/useTaxes';
import {
  useDeletePartnerPaymentCurrency,
  usePartnerPaymentCurrencies,
  useUpsertPartnerPaymentCurrency,
  type RateBasis,
  type SettlementMode,
} from '@/modules/purchases/hooks/usePartnerPaymentCurrencies';
import { useResolveSupplierPrices } from '@/modules/purchases/hooks/usePriceLists';
import { useCreatePurchaseOrder } from '@/modules/purchases/hooks/usePurchaseOrders';
import {
  FormInput,
  FormSelect,
  applyServerErrors,
  fieldErrorMessages,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useCategories } from '@/shared/hooks/useCategories';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useVendors, type Vendor } from '@/shared/hooks/useVendors';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney, formatNumber, formatRate } from '@/shared/lib/format';
import {
  allowsFractionalQuantity,
  normalizeOrderQuantity,
  purchaseOrderFormSchema,
  type PurchaseOrderFormValues,
} from '@/shared/validation/purchase-order';

import { useInvoiceScanPrefill, type InvoiceScanPrefillLine } from '../hooks/useInvoiceScanPrefill';

interface OrderLine {
  productId: string;
  productSku: string;
  productName: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  discountRate?: number;
  baseUnit?: string;
  supplierId?: string | null;
  unitOfMeasure?: string;
  conversionFactor: number;
  note?: string;
  priceSource: 'LIST' | 'MANUAL';
  listUnitCost?: number;
  priceListRevisionId?: string;
  minQuantity?: number;
  referenceCost?: number;
  taxes?: Array<{
    taxType: string;
    percentage: number;
    isWithholding?: boolean;
    base?: 'LINE' | 'IVA';
  }>;
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toDateInputValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function taxTypeFromName(name: string, isWithholding: boolean) {
  const normalized = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (/IVA/.test(normalized)) return isWithholding ? 'RETE_IVA' : 'IVA_DEBIT';
  return isWithholding && !normalized.startsWith('RETE_') ? `RETE_${normalized}` : normalized;
}

function canonicalTaxRateFromTaxes(
  taxes: NonNullable<OrderLine['taxes']> | undefined,
  fallback = 0,
) {
  const iva = taxes?.find(
    (tax) =>
      !tax.isWithholding &&
      (tax.taxType === 'IVA_DEBIT' || tax.taxType.toUpperCase().includes('IVA')),
  );
  return iva ? Number(iva.percentage) : fallback;
}

function taxBreakdownKey(tax: NonNullable<OrderLine['taxes']>[number]) {
  const taxType = tax.taxType.toUpperCase();
  if (taxType.includes('IGTF')) return 'igtf' as const;
  if (taxType.includes('IVA')) return 'iva' as const;
  return 'other' as const;
}

function lineTaxRates(line: OrderLine) {
  if (!line.taxes?.length) {
    return { salesRate: line.taxRate ?? 0, withholdingRate: 0, ivaRate: line.taxRate ?? 0 };
  }
  return {
    salesRate: line.taxes
      .filter((tax) => !tax.isWithholding)
      .reduce((sum, tax) => sum + tax.percentage, 0),
    withholdingRate: line.taxes
      .filter((tax) => tax.isWithholding)
      .reduce((sum, tax) => sum + tax.percentage, 0),
    ivaRate: canonicalTaxRateFromTaxes(line.taxes, line.taxRate ?? 0),
  };
}

const lineControlClass =
  'min-h-11 rounded-lg border border-border bg-canvas px-2 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-inset';
const panelClass = 'rounded-xl border border-border bg-surface p-4 sm:p-5';
const sectionHeadingClass = 'text-sm font-semibold text-text-primary';

function calculateOrderTotals(lines: OrderLine[], globalDiscountRate = 0) {
  const lineAmounts = lines.map((line) => {
    const gross = line.quantity * line.unitCost;
    const net = gross - gross * ((line.discountRate ?? 0) / 100);
    return { net, line, ...lineTaxRates(line) };
  });
  const subtotal = roundMoney(lineAmounts.reduce((sum, line) => sum + line.net, 0));
  const globalDiscountAmount = roundMoney(subtotal * (globalDiscountRate / 100));
  const netAfterDiscount = roundMoney(subtotal - globalDiscountAmount);
  const discountFactor = subtotal === 0 ? 0 : netAfterDiscount / subtotal;
  const taxesByCategory = lineAmounts.reduce(
    (acc, { net, line }) => {
      const salesTaxes = line.taxes?.filter((tax) => !tax.isWithholding);
      if (!salesTaxes?.length) {
        acc.iva += net * ((line.taxRate ?? 0) / 100);
        return acc;
      }
      salesTaxes.forEach((tax) => {
        acc[taxBreakdownKey(tax)] += net * (tax.percentage / 100);
      });
      return acc;
    },
    { iva: 0, igtf: 0, other: 0 } as { iva: number; igtf: number; other: number },
  );
  const taxBreakdown = {
    iva: roundMoney(taxesByCategory.iva * discountFactor),
    igtf: roundMoney(taxesByCategory.igtf * discountFactor),
    other: roundMoney(taxesByCategory.other * discountFactor),
  };
  const taxAmount = roundMoney(
    lineAmounts.reduce((sum, line) => sum + line.net * (line.salesRate / 100), 0) * discountFactor,
  );
  const withholdingAmount = roundMoney(
    lineAmounts.reduce((sum, line) => sum + line.net * (line.withholdingRate / 100), 0) *
      discountFactor,
  );
  return {
    subtotal,
    globalDiscountAmount,
    taxAmount,
    taxBreakdown,
    withholdingAmount,
    total: roundMoney(netAfterDiscount + taxAmount - withholdingAmount),
  };
}

export function PurchaseOrderFormView() {
  const { locale } = useTranslation();
  const t = useCallback((key: string) => i18nT(key, locale), [locale]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scanId = searchParams.get('scanId');
  const scanPrefillQuery = useInvoiceScanPrefill(scanId);
  const createMutation = useCreatePurchaseOrder();
  const vendorsQuery = useVendors();
  const vendors = vendorsQuery.data;
  const { data: categories } = useCategories();
  const { data: warehouses = [] } = useWarehouses();
  const { data: defaultWarehouse } = useDefaultWarehouse();
  const lowStockQuery = useLowStock();
  const taxesQuery = useTaxes();
  const baseCurrency = useBaseCurrency();
  const defaultCurrency = useReferenceCurrency();
  const { data: tenantCurrencies = [] } = useTenantCurrencies();
  const enabledCurrencyCodes = useMemo(
    () =>
      new Set(
        tenantCurrencies
          .filter((item) => item.isBase || item.isEnabled)
          .map((item) => item.currency),
      ),
    [tenantCurrencies],
  );
  const currencyOptions = useMemo(() => {
    const options = getCurrencyOptions(locale || 'es');
    if (!tenantCurrencies.length) return options;
    return options.filter((option) => enabledCurrencyCodes.has(option.value));
  }, [locale, tenantCurrencies.length, enabledCurrencyCodes]);

  const [duplicateSkuNotice, setDuplicateSkuNotice] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [taxEditorIndex, setTaxEditorIndex] = useState<number | null>(null);
  const [taxDraft, setTaxDraft] = useState<NonNullable<OrderLine['taxes']>>([]);
  const [submissionStatus, setSubmissionStatus] = useState<'draft' | 'pending' | 'issued'>(
    'pending',
  );
  const [vendorSearch, setVendorSearch] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [expectedDateDirty, setExpectedDateDirty] = useState(false);
  const [suggestedDays, setSuggestedDays] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [serverError, setServerError] = useState('');
  const [paymentPolicyError, setPaymentPolicyError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showVendorSuggestionsModal, setShowVendorSuggestionsModal] = useState(false);
  const [activeStep, setActiveStep] = useState<'supplier' | 'items'>('supplier');
  const [suggestedProductName, setSuggestedProductName] = useState('');
  const [activeVendorIndex, setActiveVendorIndex] = useState(-1);
  const [suggestedCategoryId, setSuggestedCategoryId] = useState<string | null>(null);
  const deferredVendorSearch = useDeferredValue(vendorSearch);
  const deferredProductSearch = useDeferredValue(productSearch);
  const vendorRef = useRef<HTMLDivElement>(null);
  const appliedSupplierId = useRef<string | null>(null);
  const appliedSku = useRef<string | null>(null);
  const appliedProductId = useRef<string | null>(null);
  const appliedBulkItems = useRef<string | null>(null);
  const appliedScanId = useRef<string | null>(null);
  const appliedScanError = useRef<string | null>(null);
  const pendingVendorReconciliation = useRef<string | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const formScrollRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef(activeStep);
  const vendorInputId = useId();
  const vendorListId = useId();
  const productSearchId = useId();
  const totalsHeadingId = useId();
  const linesHeadingId = useId();
  const referenceHeadingId = useId();

  const productsQuery = useInventoryProducts(selectedVendor?.id);
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);

  const form = useForm({
    defaultValues: {
      vendorId: '',
      expectedDate: '',
      currency: undefined,
      status: 'pending',
      issueDate: toDateInputValue(new Date()),
      supplierTaxIdCountry: 'VE',
      manualRate: undefined,
      rateReason: '',
      lines: [] as OrderLine[],
      subtotal: 0,
      taxAmount: 0,
      globalDiscountRate: 0,
      notes: '',
      supplierNotes: '',
      internalNotes: '',
    } as PurchaseOrderFormValues,
    validators: { onSubmit: purchaseOrderFormSchema },
    onSubmitInvalid: () => {
      setServerError(t('purchasing.reviewForm'));
    },
    onSubmit: async ({ value }) => {
      setServerError('');
      const submittedLines = (value.lines ?? []) as OrderLine[];
      if (
        submittedLines.some(
          (line) => !allowsFractionalQuantity(line.baseUnit) && !Number.isInteger(line.quantity),
        )
      ) {
        setServerError(t('purchasing.invalidDiscreteQuantity'));
        return;
      }
      const globalDiscountRate = value.globalDiscountRate ?? 0;
      const computed = submittedLines.length
        ? calculateOrderTotals(submittedLines, globalDiscountRate)
        : (() => {
            const rawSubtotal = value.subtotal ?? 0;
            const discountAmount = roundMoney(rawSubtotal * (globalDiscountRate / 100));
            return {
              subtotal: rawSubtotal,
              globalDiscountAmount: discountAmount,
              taxAmount: value.taxAmount ?? 0,
              withholdingAmount: 0,
              total: roundMoney(rawSubtotal - discountAmount + (value.taxAmount ?? 0)),
            };
          })();
      try {
        await createMutation.mutateAsync({
          vendorId: value.vendorId,
          currency: normalizeCurrency(
            value.currency ?? selectedVendor?.defaultCurrency,
            defaultCurrency,
          ),
          status: value.status ?? submissionStatus,
          manualRate: value.manualRate,
          rateReason: value.rateReason?.trim() || undefined,
          issueDate: value.issueDate || undefined,
          supplierTaxIdValue: value.supplierTaxIdValue || undefined,
          supplierTaxIdCountry: value.supplierTaxIdCountry || undefined,
          supplierTaxIdType: value.supplierTaxIdType || undefined,
          supplierFiscalCondition: value.supplierFiscalCondition || undefined,
          supplierTaxRegime: selectedVendor?.taxRegime ?? undefined,
          paymentTerms: value.paymentTerms || undefined,
          supplierQuoteReference: value.supplierQuoteReference || undefined,
          globalDiscountRate,
          globalDiscountAmount: computed.globalDiscountAmount,
          withholdingAmount: computed.withholdingAmount,
          subtotal: computed.subtotal,
          taxAmount: computed.taxAmount,
          total: computed.total,
          expectedDate: value.expectedDate,
          notes: value.notes.trim() || undefined,
          supplierNotes: value.supplierNotes?.trim() || undefined,
          internalNotes: value.internalNotes?.trim() || undefined,
          ...(submittedLines.length
            ? {
                lines: submittedLines.map((line) => ({
                  productId: line.productId,
                  warehouseId: line.warehouseId,
                  quantity: line.quantity,
                  unitCost: line.unitCost,
                  taxRate: lineTaxRates(line).ivaRate,
                  ...(line.discountRate != null ? { discountRate: line.discountRate } : {}),
                  description: line.productName,
                  unitOfMeasure: line.unitOfMeasure ?? line.baseUnit,
                  conversionFactor: line.conversionFactor,
                  priceSource: line.priceSource,
                  ...(line.priceListRevisionId
                    ? { priceListRevisionId: line.priceListRevisionId }
                    : {}),
                  ...(line.note?.trim() ? { note: line.note.trim() } : {}),
                  ...(line.taxes?.length ? { taxes: line.taxes } : {}),
                })),
              }
            : {}),
        });
        navigate('/purchasing');
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('purchasing.createOrderError')));
      }
    },
  });

  const formCurrency = useStore(form.store, (state) => state.values.currency);
  const currencyCode = normalizeCurrency(
    formCurrency ?? selectedVendor?.defaultCurrency,
    defaultCurrency,
  );
  const supplierPaymentPolicies = usePartnerPaymentCurrencies(selectedVendor?.id);
  const upsertSupplierPaymentPolicy = useUpsertPartnerPaymentCurrency(selectedVendor?.id ?? '');
  const deleteSupplierPaymentPolicy = useDeletePartnerPaymentCurrency(selectedVendor?.id ?? '');
  const paymentCurrencyOptions = useMemo(() => {
    const codes = new Set<string>([currencyCode, baseCurrency]);
    for (const item of tenantCurrencies) {
      if (item.isEnabled) codes.add(item.currency);
    }
    return Array.from(codes).filter(Boolean).sort();
  }, [currencyCode, baseCurrency, tenantCurrencies]);
  const acceptedSettlementCurrencies = useMemo(() => {
    const accepted = new Set<string>([currencyCode]);
    for (const policy of supplierPaymentPolicies.data ?? []) {
      if (policy.currency === currencyCode && policy.isEnabled && policy.settlementCurrency) {
        accepted.add(policy.settlementCurrency);
      }
    }
    return accepted;
  }, [supplierPaymentPolicies.data, currencyCode]);
  const referenceCurrencyEnabled =
    !tenantCurrencies.length || enabledCurrencyCodes.has(currencyCode);
  const showSupplierPayment = Boolean(selectedVendor);
  const rateBasisForSettlement = (mode: SettlementMode): RateBasis =>
    mode === 'SAME_AS_INVOICE' ? 'INVOICE_RATE' : 'OFFICIAL_AT_PAYMENT';
  const settlementModeForCurrency = (targetCurrency: string): SettlementMode =>
    targetCurrency === currencyCode
      ? 'SAME_AS_INVOICE'
      : targetCurrency === baseCurrency
        ? 'BASE_CURRENCY'
        : 'ALTERNATE_CURRENCY';
  const toggleSupplierPaymentCurrency = (targetCurrency: string, accepted: boolean) => {
    if (!selectedVendor || targetCurrency === currencyCode) return;
    if (!referenceCurrencyEnabled) {
      setPaymentPolicyError(
        t('purchasing.supplierPaymentCurrencyDisabled').replace('{currency}', currencyCode),
      );
      return;
    }
    setPaymentPolicyError('');
    if (!accepted) {
      deleteSupplierPaymentPolicy.mutate(
        { currency: currencyCode, settlementCurrency: targetCurrency },
        { onError: () => setPaymentPolicyError(t('purchasing.supplierPaymentSaveError')) },
      );
      return;
    }
    const mode = settlementModeForCurrency(targetCurrency);
    upsertSupplierPaymentPolicy.mutate(
      {
        currency: currencyCode,
        settlementCurrency: targetCurrency,
        settlementMode: mode,
        rateBasis: rateBasisForSettlement(mode),
        isEnabled: true,
        appliesIgtf: targetCurrency !== baseCurrency,
      },
      {
        onError: () => setPaymentPolicyError(t('purchasing.supplierPaymentSaveError')),
      },
    );
  };
  const officialRatesQuery = useCurrencyRates(
    currencyCode === baseCurrency ? undefined : currencyCode,
    baseCurrency,
  );
  const officialRate = useMemo(() => {
    const rates = officialRatesQuery.data ?? [];
    return (
      rates.find((rate) => rate.fromCurrency === currencyCode && rate.toCurrency === baseCurrency)
        ?.rate ?? null
    );
  }, [officialRatesQuery.data, currencyCode, baseCurrency]);
  const money = (value: number) => formatMoney(value, currencyCode);
  const catalogMoney = (value: number) => formatMoney(value, defaultCurrency);

  const productIdsForPricing = useMemo(() => products.map((product) => product.id), [products]);
  const resolvedPricesQuery = useResolveSupplierPrices(
    selectedVendor?.id,
    productIdsForPricing,
    currencyCode,
  );
  const priceByProductId = useMemo(
    () => new Map((resolvedPricesQuery.data ?? []).map((entry) => [entry.productId, entry])),
    [resolvedPricesQuery.data],
  );

  const lines = useStore(form.store, (state) => (state.values.lines ?? []) as OrderLine[]);
  const globalDiscountRate = useStore(form.store, (state) => state.values.globalDiscountRate ?? 0);
  const totals = useMemo(
    () => calculateOrderTotals(lines, globalDiscountRate),
    [globalDiscountRate, lines],
  );
  const taxBreakdownLabel = [
    totals.taxBreakdown.iva > 0
      ? `${t('purchasing.taxIva')} ${money(totals.taxBreakdown.iva)}`
      : null,
    totals.taxBreakdown.igtf > 0
      ? `${t('purchasing.taxIgtf')} ${money(totals.taxBreakdown.igtf)}`
      : null,
    totals.taxBreakdown.other > 0
      ? `${t('purchasing.taxOther')} ${money(totals.taxBreakdown.other)}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const setLines = useCallback(
    (updater: OrderLine[] | ((current: OrderLine[]) => OrderLine[])) => {
      const current = (form.getFieldValue('lines') ?? []) as OrderLine[];
      form.setFieldValue('lines', typeof updater === 'function' ? updater(current) : updater);
    },
    [form],
  );

  const vendorId = useStore(form.store, (state) => state.values.vendorId);
  const expectedDate = useStore(form.store, (state) => state.values.expectedDate);
  const subtotal = useStore(form.store, (state) => state.values.subtotal);
  const supplierQuoteReference = useStore(
    form.store,
    (state) => state.values.supplierQuoteReference ?? '',
  );
  const taxAmount = useStore(form.store, (state) => state.values.taxAmount);
  const manualRate = useStore(form.store, (state) => state.values.manualRate);
  const rateVariancePct =
    manualRate != null && officialRate
      ? (Math.abs(manualRate - officialRate) / officialRate) * 100
      : null;
  const vendorErrors = useStore(form.store, (state) =>
    fieldErrorMessages(state.fieldMeta.vendorId?.errors),
  );
  const expectedDateErrors = useStore(form.store, (state) =>
    fieldErrorMessages(state.fieldMeta.expectedDate?.errors),
  );

  useEffect(() => {
    if (previousStepRef.current === activeStep) return;
    previousStepRef.current = activeStep;
    if (formScrollRef.current) formScrollRef.current.scrollTop = 0;
    stepHeadingRef.current?.focus();
  }, [activeStep]);

  useEffect(() => {
    if (serverError) errorSummaryRef.current?.focus();
  }, [serverError]);

  useEffect(() => {
    if (!lines.length) return;
    if (form.state.values.subtotal !== totals.subtotal) {
      form.setFieldValue('subtotal', totals.subtotal);
    }
    if (form.state.values.taxAmount !== totals.taxAmount) {
      form.setFieldValue('taxAmount', totals.taxAmount);
    }
  }, [form, lines.length, totals.subtotal, totals.taxAmount]);

  useEffect(() => {
    if (!lines.length) return;
    const fallbackWarehouseId = defaultWarehouse?.id ?? warehouses[0]?.id;
    if (!fallbackWarehouseId || !lines.some((line) => !line.warehouseId)) return;
    setLines((current) =>
      current.map((line) =>
        line.warehouseId ? line : { ...line, warehouseId: fallbackWarehouseId },
      ),
    );
  }, [defaultWarehouse?.id, warehouses, lines, setLines]);

  const buildLine = useCallback(
    (
      product: InventoryProduct,
      overrides?: { warehouseId?: string; quantity?: number },
    ): OrderLine => {
      const resolved = priceByProductId.get(product.id);
      const quantity = normalizeOrderQuantity(
        overrides?.quantity ?? 1,
        resolved?.purchaseUnit ?? product.purchaseUnit ?? product.baseUnit,
      );
      const applicableListPrice =
        resolved && (resolved.minQuantity == null || quantity >= resolved.minQuantity)
          ? resolved
          : undefined;
      const conversionFactor =
        applicableListPrice?.conversionFactor ??
        resolved?.conversionFactor ??
        product.conversionFactor ??
        1;
      const referenceCost =
        Number(product.averageCost ?? product.supplierUnitCost ?? 0) * conversionFactor;
      const fallbackCost =
        Number(product.supplierUnitCost ?? product.averageCost ?? 0) * conversionFactor;
      const unitCost =
        applicableListPrice?.unitPrice ?? (fallbackCost > 0 ? fallbackCost : referenceCost);
      return {
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        warehouseId: overrides?.warehouseId || defaultWarehouse?.id || warehouses[0]?.id || '',
        quantity,
        unitCost: unitCost > 0 ? unitCost : 0.0001,
        taxRate: Number(product.taxRate ?? 0),
        discountRate: 0,
        baseUnit: product.baseUnit,
        supplierId: product.supplierId ?? selectedVendor?.id ?? null,
        unitOfMeasure:
          applicableListPrice?.purchaseUnit ??
          resolved?.purchaseUnit ??
          product.purchaseUnit ??
          product.baseUnit,
        conversionFactor,
        note: '',
        priceSource: applicableListPrice ? 'LIST' : 'MANUAL',
        listUnitCost: resolved?.unitPrice,
        priceListRevisionId: resolved?.revisionId,
        minQuantity: resolved?.minQuantity ?? undefined,
        referenceCost,
      };
    },
    [priceByProductId, defaultWarehouse, warehouses, selectedVendor],
  );

  const addLine = useCallback(
    (product: InventoryProduct, overrides?: { warehouseId?: string; quantity?: number }) => {
      const currentLines = (form.getFieldValue('lines') ?? []) as OrderLine[];
      const existingIndex = currentLines.findIndex(
        (item) =>
          item.productId === product.id &&
          item.warehouseId ===
            (overrides?.warehouseId || defaultWarehouse?.id || warehouses[0]?.id || ''),
      );
      const line = buildLine(product, overrides);
      if (existingIndex >= 0) {
        const existing = currentLines[existingIndex];
        const mergedQuantity = normalizeOrderQuantity(
          existing.quantity + line.quantity,
          existing.unitOfMeasure ?? line.unitOfMeasure,
        );
        line.quantity = mergedQuantity;
        line.unitCost = existing.unitCost > 0 ? existing.unitCost : line.unitCost;
        line.priceSource = existing.priceSource ?? line.priceSource;
        line.listUnitCost = existing.listUnitCost ?? line.listUnitCost;
        line.priceListRevisionId = existing.priceListRevisionId ?? line.priceListRevisionId;
        line.minQuantity = existing.minQuantity ?? line.minQuantity;
        line.referenceCost = existing.referenceCost ?? line.referenceCost;
      }
      const isDuplicate = existingIndex >= 0;
      setDuplicateSkuNotice(
        isDuplicate
          ? t('purchasing.duplicateSkuMerged').replace('{sku}', line.productSku ?? '')
          : '',
      );
      setLines((current) => {
        const index = current.findIndex(
          (item) => item.productId === product.id && item.warehouseId === line.warehouseId,
        );
        if (index < 0) return [...current, line];
        return current.map((item, i) => (i === index ? { ...item, ...line } : item));
      });
    },
    [form, setLines, setDuplicateSkuNotice, buildLine, t, defaultWarehouse, warehouses],
  );

  const updateLine = (index: number, patch: Partial<OrderLine>) => {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const removeLine = (index: number) => {
    setDuplicateSkuNotice('');
    setLines((current) => current.filter((_, i) => i !== index));
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (vendorRef.current && !vendorRef.current.contains(e.target as Node)) {
        setShowVendorDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filteredVendors = (vendors ?? []).filter(
    (v: Vendor) =>
      v.legalName.toLowerCase().includes(deferredVendorSearch.toLowerCase()) ||
      v.taxId.toLowerCase().includes(deferredVendorSearch.toLowerCase()),
  );

  const lowStockProductIds = useMemo(
    () => new Set((lowStockQuery.data ?? []).map((row) => row.productId)),
    [lowStockQuery.data],
  );
  const filteredProducts = products.filter(
    (p) =>
      (!onlyLowStock || lowStockProductIds.has(p.id)) &&
      (p.name.toLowerCase().includes(deferredProductSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(deferredProductSearch.toLowerCase())),
  );

  useEffect(() => {
    setActiveVendorIndex((index) => Math.min(index, filteredVendors.length - 1));
  }, [filteredVendors.length]);

  const handleVendorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setShowVendorDropdown(false);
      setActiveVendorIndex(-1);
      return;
    }
    if (event.key === 'Tab') {
      setShowVendorDropdown(false);
      return;
    }
    if (!showVendorDropdown && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setShowVendorDropdown(true);
      setActiveVendorIndex(filteredVendors.length ? 0 : -1);
      return;
    }
    if (!showVendorDropdown || filteredVendors.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveVendorIndex((index) => (index + 1) % filteredVendors.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveVendorIndex((index) => (index <= 0 ? filteredVendors.length - 1 : index - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveVendorIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveVendorIndex(filteredVendors.length - 1);
    } else if (event.key === 'Enter' && activeVendorIndex >= 0) {
      event.preventDefault();
      selectVendor(filteredVendors[activeVendorIndex]);
    }
  };

  const formatDateInput = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const clearVendor = useCallback(() => {
    pendingVendorReconciliation.current = null;
    form.setFieldValue('vendorId', '');
    form.setFieldValue('supplierTaxIdValue', '');
    form.setFieldValue('supplierTaxIdType', '');
    form.setFieldValue('supplierFiscalCondition', '');
    form.setFieldValue('paymentTerms', '');
    setSelectedVendor(null);
    setSuggestedCategoryId(null);
    setSuggestedProductName('');
    setSuggestedDays(null);
    setShowVendorSuggestionsModal(false);
    setProductSearch('');
  }, [form]);

  const selectVendor = useCallback(
    (v: Vendor) => {
      if (v.id !== vendorId) {
        pendingVendorReconciliation.current = lines.length ? v.id : null;
        if (!lines.length) setProductSearch('');
      }
      form.setFieldValue('vendorId', v.id);
      form.setFieldValue('currency', normalizeCurrency(v.defaultCurrency, defaultCurrency));
      form.setFieldValue('supplierTaxIdValue', v.taxId ?? '');
      form.setFieldValue(
        'supplierTaxIdCountry',
        /^[A-Z]{2}/.test(v.taxId ?? '') ? v.taxId.slice(0, 2) : 'VE',
      );
      form.setFieldValue(
        'supplierTaxIdType',
        /^[A-Z]/.test(v.taxId ?? '') ? v.taxId.charAt(0) : '',
      );
      form.setFieldValue('supplierFiscalCondition', v.fiscalCondition ?? '');
      form.setFieldValue('paymentTerms', v.paymentTerms ?? '');
      setSelectedVendor(v);
      setVendorSearch(v.legalName);
      setShowVendorDropdown(false);
      setActiveVendorIndex(-1);
      setSuggestedCategoryId(null);
      setSuggestedProductName('');
      setShowVendorSuggestionsModal(false);
      if (v.deliveryDays != null && !expectedDateDirty) {
        const d = new Date();
        d.setDate(d.getDate() + v.deliveryDays);
        form.setFieldValue('expectedDate', formatDateInput(d));
      }
      setSuggestedDays(v.deliveryDays ?? null);
    },
    [defaultCurrency, expectedDateDirty, form, lines.length, vendorId],
  );

  useEffect(() => {
    if (selectedVendor?.defaultCurrency) return;
    form.setFieldValue('currency', defaultCurrency);
  }, [defaultCurrency, form, selectedVendor?.defaultCurrency]);

  useEffect(() => {
    if (!tenantCurrencies.length) return;
    const current = normalizeCurrency(formCurrency, defaultCurrency);
    if (enabledCurrencyCodes.has(current)) return;
    const fallback = enabledCurrencyCodes.has(defaultCurrency) ? defaultCurrency : baseCurrency;
    form.setFieldValue('currency', fallback);
  }, [
    baseCurrency,
    defaultCurrency,
    enabledCurrencyCodes,
    form,
    formCurrency,
    tenantCurrencies.length,
  ]);

  useEffect(() => {
    const pendingVendorId = pendingVendorReconciliation.current;
    if (!pendingVendorId || pendingVendorId !== selectedVendor?.id) return;
    if (productsQuery.isFetching || productsQuery.data === undefined) return;
    if (productIdsForPricing.length > 0 && resolvedPricesQuery.isFetching) return;
    pendingVendorReconciliation.current = null;
    const available = new Map(products.map((p) => [p.id, p]));
    const missingProducts = lines.filter((line) => !available.has(line.productId));
    setLines((current) =>
      current.flatMap((line) => {
        const product = available.get(line.productId);
        if (!product) return [];
        const resolved = priceByProductId.get(product.id);
        const unitOfMeasure = resolved?.purchaseUnit ?? product.purchaseUnit ?? product.baseUnit;
        const applicableListPrice =
          resolved && (resolved.minQuantity == null || line.quantity >= resolved.minQuantity)
            ? resolved
            : undefined;
        const conversionFactor =
          applicableListPrice?.conversionFactor ??
          resolved?.conversionFactor ??
          product.conversionFactor ??
          1;
        const referenceCost =
          Number(product.averageCost ?? product.supplierUnitCost ?? 0) * conversionFactor;
        const fallbackCost =
          Number(product.supplierUnitCost ?? product.averageCost ?? 0) * conversionFactor;
        const resolvedCost =
          applicableListPrice?.unitPrice ??
          (line.unitCost > 0 ? line.unitCost : fallbackCost > 0 ? fallbackCost : referenceCost);
        return [
          {
            ...line,
            unitCost: resolvedCost > 0 ? resolvedCost : 0.0001,
            taxRate: Number(product.taxRate ?? 0),
            baseUnit: product.baseUnit,
            supplierId: product.supplierId ?? pendingVendorId,
            unitOfMeasure,
            conversionFactor,
            priceSource: applicableListPrice ? 'LIST' : (line.priceSource ?? 'MANUAL'),
            listUnitCost: resolved?.unitPrice ?? line.listUnitCost,
            priceListRevisionId: resolved?.revisionId ?? line.priceListRevisionId,
            minQuantity: resolved?.minQuantity ?? line.minQuantity,
            referenceCost,
          },
        ];
      }),
    );
    if (missingProducts.length) setProductSearch('');
  }, [
    products,
    productsQuery.data,
    productsQuery.isFetching,
    selectedVendor?.id,
    lines,
    priceByProductId,
    productIdsForPricing.length,
    resolvedPricesQuery.isFetching,
    setLines,
  ]);

  const suggestVendorsForProduct = useCallback(
    (product: InventoryProduct) => {
      const category = (categories ?? []).find((c: any) => c.name === product.category);
      setSuggestedCategoryId(category?.id ?? null);
      setSuggestedProductName(product.name);
    },
    [categories],
  );

  const suggestedVendors = useMemo(
    () =>
      suggestedCategoryId
        ? (vendors ?? []).filter(
            (v: Vendor) =>
              v.id !== vendorId &&
              Array.isArray(v.categoryIds) &&
              v.categoryIds.includes(suggestedCategoryId),
          )
        : [],
    [suggestedCategoryId, vendors, vendorId],
  );

  useEffect(() => {
    const supplierId = searchParams.get('supplierId');
    if (!supplierId || appliedSupplierId.current === supplierId) return;
    const vendor = (vendors ?? []).find((v: Vendor) => v.id === supplierId);
    if (!vendor) return;
    appliedSupplierId.current = supplierId;
    selectVendor(vendor);
  }, [searchParams, vendors, selectVendor]);

  useEffect(() => {
    const sku = searchParams.get('sku');
    if (!sku || appliedSku.current === sku) return;
    const product = products.find((p) => p.sku === sku);
    if (!product) return;
    appliedSku.current = sku;
    setActiveStep('items');
    setProductSearch(sku);
    suggestVendorsForProduct(product);
  }, [searchParams, products, suggestVendorsForProduct]);

  useEffect(() => {
    const productId = searchParams.get('productId');
    if (!productId || searchParams.has('items') || appliedProductId.current === productId) return;
    const supplierId = searchParams.get('supplierId');
    if (supplierId && appliedSupplierId.current !== supplierId) return;
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    if (supplierId && product.supplierId !== supplierId) return;
    appliedProductId.current = productId;
    setActiveStep('items');
    const quantityParam = searchParams.get('quantity');
    const parsedQuantity = Number(quantityParam);
    const quantity =
      quantityParam && Number.isFinite(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 1;
    setProductSearch(product.sku || product.name);
    suggestVendorsForProduct(product);
    addLine(product, {
      quantity,
      warehouseId: searchParams.get('warehouseId') || undefined,
    });
  }, [searchParams, products, suggestVendorsForProduct, addLine]);

  useEffect(() => {
    const rawItems = searchParams.get('items');
    if (!rawItems || appliedBulkItems.current === rawItems) return;
    let items: Array<{ productId?: string; quantity?: number; warehouseId?: string }>;
    try {
      items = JSON.parse(rawItems);
    } catch {
      return;
    }
    if (!Array.isArray(items) || !items.length || items.some((item) => !item.productId)) return;
    const resolved: Array<{ product: InventoryProduct; quantity: number; warehouseId?: string }> =
      [];
    for (const item of items) {
      const product = products.find((candidate) => candidate.id === item.productId);
      if (!product) return;
      resolved.push({
        product,
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
        warehouseId: item.warehouseId || searchParams.get('warehouseId') || undefined,
      });
    }
    appliedBulkItems.current = rawItems;
    setActiveStep('items');
    for (const item of resolved) {
      addLine(item.product, { quantity: item.quantity, warehouseId: item.warehouseId });
    }
  }, [searchParams, products, addLine]);

  useEffect(() => {
    if (!scanId) return;
    if (scanPrefillQuery.isError && appliedScanError.current !== scanId) {
      appliedScanError.current = scanId;
      toastService.error('No se pudo precargar el documento escaneado');
    }
  }, [scanId, scanPrefillQuery.isError]);

  useEffect(() => {
    if (!scanId || appliedScanId.current === scanId) return;
    if (searchParams.get('items')) return; // bulk items flow owns prefill
    const prefill = scanPrefillQuery.data;
    if (!prefill) return;
    if (vendorsQuery.isLoading || productsQuery.isLoading) return;
    if (vendorsQuery.isFetching || productsQuery.isFetching) return;

    appliedScanId.current = scanId;
    const po = prefill.purchaseOrder ?? {};

    if (!searchParams.get('supplierId')) {
      const vendorIdFromScan = po.vendorId || prefill.supplier?.matchedPartnerId || undefined;
      if (vendorIdFromScan) {
        const vendor = (vendors ?? []).find((v: Vendor) => v.id === vendorIdFromScan);
        if (vendor) selectVendor(vendor);
      }
    }

    if (po.issueDate) form.setFieldValue('issueDate', po.issueDate);
    if (po.currency)
      form.setFieldValue('currency', normalizeCurrency(po.currency, defaultCurrency));
    if (po.supplierQuoteReference)
      form.setFieldValue('supplierQuoteReference', po.supplierQuoteReference);
    if (po.supplierNotes) form.setFieldValue('supplierNotes', po.supplierNotes);
    if (po.supplierTaxIdValue) form.setFieldValue('supplierTaxIdValue', po.supplierTaxIdValue);
    if (po.supplierTaxIdType) form.setFieldValue('supplierTaxIdType', po.supplierTaxIdType);
    if (po.supplierTaxIdCountry)
      form.setFieldValue('supplierTaxIdCountry', po.supplierTaxIdCountry);

    // Merge duplicate scanned lines by productId before applying: sum quantities,
    // keep the first scanned pricing so later duplicates cannot overwrite it.
    const mergedLines = new Map<
      string,
      InvoiceScanPrefillLine & { quantity: number; unitCost: number }
    >();
    let unmatched = 0;
    for (const line of po.lines ?? []) {
      if (!line.productId || !products.some((p) => p.id === line.productId)) {
        unmatched++;
        continue;
      }
      const quantity = line.quantity > 0 ? line.quantity : 1;
      const unitCost =
        typeof line.unitCost === 'number' && Number.isFinite(line.unitCost) ? line.unitCost : 0;
      const existing = mergedLines.get(line.productId);
      if (existing) {
        existing.quantity += quantity;
        continue;
      }
      mergedLines.set(line.productId, { ...line, quantity, unitCost });
    }

    const targetWarehouseId = defaultWarehouse?.id || warehouses[0]?.id || '';
    const matched = Array.from(mergedLines.entries()).flatMap(([productId, line]) => {
      const product = products.find((p) => p.id === productId);
      return product ? [{ product, line }] : [];
    });

    for (const { product, line } of matched) {
      addLine(product, { quantity: line.quantity });
    }

    if (matched.length > 0) {
      setLines((current) =>
        current.map((l) => {
          const scanned = mergedLines.get(l.productId);
          if (!scanned || l.warehouseId !== targetWarehouseId) return l;
          return {
            ...l,
            unitCost: scanned.unitCost,
            taxRate: scanned.taxRate ?? l.taxRate,
            discountRate: scanned.discountRate ?? l.discountRate,
            unitOfMeasure: scanned.unitOfMeasure ?? l.unitOfMeasure,
            conversionFactor: scanned.conversionFactor ?? l.conversionFactor,
            productName: scanned.description || l.productName,
            priceSource: 'MANUAL' as const,
          };
        }),
      );
      setActiveStep('items');
    }

    if (unmatched > 0) {
      toastService.error(
        `${unmatched} línea(s) del documento no se pudieron precargar (producto no identificado)`,
      );
    }
    const headerApplied = Boolean(
      po.issueDate ||
      po.currency ||
      po.supplierQuoteReference ||
      po.supplierNotes ||
      po.vendorId ||
      prefill.supplier?.matchedPartnerId,
    );
    if (matched.length > 0 || headerApplied) {
      toastService.success('Datos precargados desde documento escaneado');
    }
  }, [
    scanId,
    scanPrefillQuery.data,
    scanPrefillQuery.isError,
    vendorsQuery.isLoading,
    vendorsQuery.isFetching,
    productsQuery.isLoading,
    productsQuery.isFetching,
    vendors,
    products,
    searchParams,
    form,
    defaultCurrency,
    selectVendor,
    addLine,
    setLines,
    defaultWarehouse?.id,
    warehouses,
  ]);
  const hasLines = lines.length > 0;
  const confirmationTotals = hasLines
    ? totals
    : (() => {
        const rawSubtotal = roundMoney(subtotal ?? 0);
        const discountAmount = roundMoney(rawSubtotal * (globalDiscountRate / 100));
        const taxes = roundMoney(taxAmount ?? 0);
        return {
          subtotal: rawSubtotal,
          globalDiscountAmount: discountAmount,
          taxAmount: taxes,
          withholdingAmount: 0,
          total: roundMoney(rawSubtotal - discountAmount + taxes),
        };
      })();

  const chooseSuggestedVendor = (vendor: Vendor) => {
    selectVendor(vendor);
    setShowVendorSuggestionsModal(false);
  };

  const openCreateModal = (status: 'draft' | 'pending' | 'issued' = 'pending') => {
    const { hasErrored } = form.validateSync('submit');
    if (hasErrored) {
      if (
        !vendorId ||
        !expectedDate ||
        (manualRate != null && !form.getFieldValue('rateReason')?.trim())
      ) {
        setActiveStep('supplier');
      }
      setServerError(t('purchasing.reviewForm'));
      return;
    }
    form.setFieldValue('status', status);
    setSubmissionStatus(status);
    setServerError('');
    setShowCreateModal(true);
  };

  const openTaxEditor = (index: number) => {
    const line = lines[index];
    if (!line) return;
    setTaxDraft(
      line.taxes?.length
        ? line.taxes
        : line.taxRate
          ? [{ taxType: 'IVA_DEBIT', percentage: line.taxRate, isWithholding: false, base: 'LINE' }]
          : [],
    );
    setTaxEditorIndex(index);
  };

  const setCatalogTax = (tax: Tax, included: boolean) => {
    const taxType = taxTypeFromName(tax.name, false);
    setTaxDraft((current) => {
      const withoutCurrent = current.filter(
        (item) => item.taxType !== taxType && item.taxType !== taxTypeFromName(tax.name, true),
      );
      if (!included) return withoutCurrent;
      return [
        ...withoutCurrent,
        { taxType, percentage: Number(tax.rate ?? 0), isWithholding: false, base: 'LINE' },
      ];
    });
  };

  const updateDraftTax = (
    taxType: string,
    patch: Partial<NonNullable<OrderLine['taxes']>[number]>,
  ) => {
    setTaxDraft((current) =>
      current.map((item) => {
        if (item.taxType !== taxType) return item;
        const next = { ...item, ...patch };
        if (
          patch.isWithholding !== undefined &&
          patch.isWithholding !== item.isWithholding &&
          /IVA/.test(item.taxType)
        ) {
          next.taxType = patch.isWithholding ? 'RETE_IVA' : 'IVA_DEBIT';
          next.base = patch.isWithholding ? 'IVA' : 'LINE';
        }
        return next;
      }),
    );
  };

  const saveTaxEditor = () => {
    if (taxEditorIndex == null) return;
    updateLine(taxEditorIndex, {
      taxes: taxDraft,
      taxRate: canonicalTaxRateFromTaxes(taxDraft),
    });
    setTaxEditorIndex(null);
  };

  const headerSection = (
    <section className={panelClass} aria-labelledby={`${vendorInputId}-heading`}>
      <h2
        id={`${vendorInputId}-heading`}
        ref={stepHeadingRef}
        tabIndex={-1}
        className={`mb-4 ${sectionHeadingClass} focus:outline-none`}
      >
        {t('purchasing.orderHeader')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <form.Field name="vendorId">
          {() => (
            <div className="relative min-w-0 sm:col-span-2 lg:col-span-3" ref={vendorRef}>
              <label
                htmlFor={vendorInputId}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                {t('purchasing.vendor')}
              </label>
              <div className="relative">
                <input
                  id={vendorInputId}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls={vendorListId}
                  aria-expanded={showVendorDropdown}
                  aria-activedescendant={
                    activeVendorIndex >= 0 ? `${vendorListId}-${activeVendorIndex}` : undefined
                  }
                  aria-invalid={vendorErrors.length > 0 || undefined}
                  aria-describedby={vendorErrors.length ? `${vendorInputId}-error` : undefined}
                  type="text"
                  autoComplete="off"
                  value={vendorSearch}
                  onChange={(e) => {
                    setVendorSearch(e.target.value);
                    setShowVendorDropdown(true);
                    setActiveVendorIndex(-1);
                    form.setFieldValue('vendorId', '');
                    setSelectedVendor(null);
                    setSuggestedCategoryId(null);
                    setSuggestedDays(null);
                    setProductSearch('');
                  }}
                  onKeyDown={handleVendorKeyDown}
                  onFocus={() => setShowVendorDropdown(true)}
                  placeholder={t('purchasing.vendorSearchPlaceholder')}
                  className="min-h-11 w-full rounded-lg border border-border bg-canvas py-2 pl-3 pr-11 text-sm text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:min-h-0"
                />
                {selectedVendor && (
                  <button
                    type="button"
                    aria-label={t('common.clear')}
                    onClick={clearVendor}
                    className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent xl:h-8 xl:w-8"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
              {vendorErrors.length > 0 && (
                <p id={`${vendorInputId}-error`} role="alert" className="mt-1 text-xs text-error">
                  {vendorErrors.join(' · ')}
                </p>
              )}
              {showVendorDropdown && (
                <div
                  id={vendorListId}
                  className="absolute inset-x-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
                >
                  {vendorsQuery.isPending ? (
                    <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-text-secondary">
                      <Skeleton className="h-3 w-3 rounded-full" /> {t('common.loading')}
                    </div>
                  ) : vendorsQuery.isError ? (
                    <ReadErrorAlert
                      error={vendorsQuery.error}
                      onRetry={() => void vendorsQuery.refetch()}
                      className="p-3"
                    />
                  ) : filteredVendors.length === 0 ? (
                    <p className="px-3 py-2.5 text-sm text-text-secondary">
                      {t('purchasing.noResults')}
                    </p>
                  ) : (
                    filteredVendors.map((v, index) => (
                      <button
                        type="button"
                        key={v.id}
                        aria-label={v.legalName}
                        aria-pressed={index === activeVendorIndex}
                        id={`${vendorListId}-${index}`}
                        onMouseEnter={() => setActiveVendorIndex(index)}
                        onClick={() => selectVendor(v)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${index === activeVendorIndex ? 'bg-accent/10 text-accent' : 'text-text-primary hover:bg-surface-raised'}`}
                      >
                        <span className="flex w-full items-center justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate">{v.legalName}</span>
                            <span className="block truncate text-xs text-text-secondary">
                              {v.taxId}
                            </span>
                          </span>
                          <span className="ml-3 shrink-0 text-xs text-text-secondary">
                            {v.defaultCurrency}
                          </span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </form.Field>
        <FormInput form={form} name="supplierTaxIdValue" label={t('purchasing.supplierTaxId')} />
        <FormInput
          form={form}
          name="supplierTaxIdCountry"
          label={t('purchasing.supplierTaxIdCountry')}
          maxLength={2}
        />
        <FormInput form={form} name="supplierTaxIdType" label={t('purchasing.supplierTaxIdType')} />
        <FormInput
          form={form}
          name="supplierFiscalCondition"
          label={t('purchasing.supplierFiscalCondition')}
        />
        <FormInput form={form} name="paymentTerms" label={t('purchasing.paymentTerms')} />
        <FormInput
          form={form}
          name="supplierQuoteReference"
          label={t('purchasing.supplierQuoteReference')}
        />
        <form.Field name="expectedDate">
          {(field) => (
            <div>
              <label
                htmlFor={field.name}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                {t('purchasing.expectedDate')}
              </label>
              <input
                id={field.name}
                type="date"
                value={(field.state.value as string) ?? ''}
                onChange={(e) => {
                  setExpectedDateDirty(true);
                  field.handleChange(e.target.value);
                }}
                onBlur={field.handleBlur}
                aria-invalid={expectedDateErrors.length > 0 || undefined}
                aria-describedby={expectedDateErrors.length ? `${field.name}-error` : undefined}
                className="min-h-11 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:min-h-0"
              />
              {expectedDateErrors.length > 0 && (
                <p id={`${field.name}-error`} role="alert" className="mt-1 text-xs text-error">
                  {expectedDateErrors.join(' · ')}
                </p>
              )}
              {!expectedDateDirty && suggestedDays != null && (
                <p className="mt-2 text-xs text-text-secondary">
                  {t('purchasing.expectedDateSuggested').replace('{days}', String(suggestedDays))}
                </p>
              )}
            </div>
          )}
        </form.Field>
        <FormInput
          form={form}
          name="issueDate"
          label={t('purchasing.issueDate')}
          type="date"
          required
        />
        <FormSelect
          form={form}
          name="currency"
          label={t('purchasing.currency')}
          options={currencyOptions}
        />
        <form.Field name="manualRate">
          {(field) => (
            <div>
              <label
                htmlFor={field.name}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                {t('purchasing.manualRate')}
              </label>
              <input
                id={field.name}
                type="number"
                min={0}
                step="any"
                value={(field.state.value as number | undefined) ?? ''}
                onChange={(event) =>
                  field.handleChange(
                    event.target.value === '' ? undefined : Number(event.target.value),
                  )
                }
                onBlur={field.handleBlur}
                className="min-h-11 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:min-h-0"
              />
              {officialRate != null && (
                <p className="mt-1 text-xs text-text-secondary">
                  {t('purchasing.officialRate')}: {formatRate(officialRate)}
                </p>
              )}
              {rateVariancePct != null && (
                <output
                  className={`mt-1 inline-flex rounded px-2 py-0.5 text-xs ${rateVariancePct > 5 ? 'bg-error/10 text-error' : 'bg-surface-raised text-text-secondary'}`}
                >
                  {t('purchasing.rateVarianceWarning').replace(
                    '{pct}',
                    formatNumber(rateVariancePct, 2),
                  )}
                </output>
              )}
              {field.state.meta.errors.length > 0 && (
                <p role="alert" className="mt-1 text-xs text-error">
                  {fieldErrorMessages(field.state.meta.errors).join(' · ')}
                </p>
              )}
            </div>
          )}
        </form.Field>
        <form.Field name="rateReason">
          {(field) => (
            <div>
              <label
                htmlFor={field.name}
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                {t('purchasing.rateReason')}
              </label>
              <input
                id={field.name}
                type="text"
                maxLength={500}
                disabled={manualRate == null}
                value={(field.state.value as string | undefined) ?? ''}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                placeholder={t('purchasing.rateReason')}
                className="min-h-11 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60 xl:min-h-0"
              />
              {field.state.meta.errors.length > 0 && (
                <p role="alert" className="mt-1 text-xs text-error">
                  {fieldErrorMessages(field.state.meta.errors).join(' · ')}
                </p>
              )}
            </div>
          )}
        </form.Field>
      </div>
      {showSupplierPayment && (
        <section className="mt-4 rounded-xl border border-border bg-surface-raised/40 p-4">
          <h3 className="text-sm font-semibold text-text-primary">
            {t('purchasing.supplierPaymentTitle')}
          </h3>
          <p className="mt-1 text-xs text-text-secondary">
            {t('purchasing.supplierPaymentHint')
              .replace('{currency}', currencyCode)
              .replace('{baseCurrency}', baseCurrency)}
          </p>
          {referenceCurrencyEnabled ? (
            <fieldset
              className="mt-3"
              disabled={
                supplierPaymentPolicies.isPending ||
                upsertSupplierPaymentPolicy.isPending ||
                deleteSupplierPaymentPolicy.isPending
              }
            >
              <legend className="text-xs font-medium text-text-secondary">
                {t('purchasing.supplierPaymentAcceptedCurrencies')}
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {paymentCurrencyOptions.map((option) => {
                  const isOrderCurrency = option === currencyCode;
                  const checked = isOrderCurrency || acceptedSettlementCurrencies.has(option);
                  const detail = isOrderCurrency
                    ? t('purchasing.supplierPaymentOrderCurrency')
                    : option === baseCurrency
                      ? t('purchasing.supplierPaymentBaseCurrencyOption')
                      : t('purchasing.supplierPaymentOtherCurrency');
                  return (
                    <label
                      key={option}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary has-[:disabled]:opacity-70"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isOrderCurrency}
                        onChange={(event) =>
                          toggleSupplierPaymentCurrency(option, event.target.checked)
                        }
                        className="h-4 w-4 accent-accent"
                      />
                      <span className="font-medium">{option}</span>
                      <span className="text-xs text-text-secondary">{detail}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning"
            >
              {t('purchasing.supplierPaymentCurrencyDisabled').replace('{currency}', currencyCode)}
            </p>
          )}
          <p className="mt-2 text-xs text-text-secondary">
            {t('purchasing.supplierPaymentStoredInFicha')}
          </p>
          {(upsertSupplierPaymentPolicy.isPending || deleteSupplierPaymentPolicy.isPending) && (
            <p className="mt-1 text-xs text-text-secondary">{t('common.saving')}</p>
          )}
          {paymentPolicyError && (
            <p role="alert" className="mt-1 text-xs text-error">
              {paymentPolicyError}
            </p>
          )}
        </section>
      )}
      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          {t('purchasing.additionalNotes')}
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormInput
            form={form}
            name="supplierNotes"
            label={t('purchasing.supplierNotes')}
            multiline
            rows={2}
          />
          <FormInput
            form={form}
            name="internalNotes"
            label={t('purchasing.internalNotes')}
            multiline
            rows={2}
          />
        </div>
      </details>
    </section>
  );

  const referenceSection = (
    <section
      className={`${panelClass} xl:flex xl:h-full xl:flex-col`}
      aria-labelledby={`${referenceHeadingId}-heading`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`${referenceHeadingId}-heading`}
          ref={stepHeadingRef}
          tabIndex={-1}
          className={`${sectionHeadingClass} focus:outline-none`}
        >
          {t('purchasing.referenceProducts')}
        </h2>
        <span className="text-xs text-text-secondary">{filteredProducts.length}</span>
      </div>
      {suggestedCategoryId && suggestedVendors.length > 0 && (
        <div className="mb-4 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-text-primary">
              {t('purchasing.suggestedVendors')}
            </h3>
            <button
              type="button"
              onClick={() => setShowVendorSuggestionsModal(true)}
              className="rounded text-xs font-medium text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent"
            >
              {t('purchasing.viewAllSuggestions')}
            </button>
          </div>
          {suggestedProductName && (
            <p className="mt-0.5 text-xs text-text-secondary">
              {t('purchasing.suggestedVendorsFor').replace('{product}', suggestedProductName)}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestedVendors.slice(0, 2).map((v) => (
              <button
                type="button"
                key={v.id}
                onClick={() => chooseSuggestedVendor(v)}
                aria-label={v.legalName}
                className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-left text-xs text-text-primary transition-colors hover:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="max-w-40 truncate">{v.legalName}</span>
                <span className="shrink-0 text-text-secondary">
                  {v.deliveryDays != null
                    ? t('purchasing.deliveryDays').replace('{days}', String(v.deliveryDays))
                    : t('purchasing.deliveryUndefined')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <label
          htmlFor={productSearchId}
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          {t('purchasing.productSearchLabel')}
        </label>
        <input
          id={productSearchId}
          type="search"
          value={productSearch}
          onChange={(e) => setProductSearch(e.target.value)}
          placeholder={t('purchasing.productSearchPlaceholder')}
          className="min-h-11 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:min-h-0"
        />
      </div>
      <div className="mt-2 flex min-h-9 items-center text-xs text-text-secondary">
        <Switch isSelected={onlyLowStock} onChange={setOnlyLowStock}>
          <Switch.Content className="flex cursor-pointer items-center gap-2">
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <span>{t('purchasing.onlyLowStock')}</span>
          </Switch.Content>
        </Switch>
      </div>
      <div className="mt-3 min-h-[15rem] flex-1 overflow-y-auto rounded-xl border border-border bg-canvas xl:min-h-0">
        {productsQuery.isPending ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : productsQuery.isError ? (
          <ReadErrorAlert
            error={productsQuery.error}
            onRetry={() => void productsQuery.refetch()}
            className="p-3"
          />
        ) : filteredProducts.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-text-secondary">
            {t('purchasing.noResults')}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {filteredProducts.map((p) => {
              const alreadyAdded = lines.some((line) => line.productId === p.id);
              return (
                <button
                  type="button"
                  key={p.id}
                  disabled={alreadyAdded}
                  onClick={() => {
                    addLine(p);
                    suggestVendorsForProduct(p);
                  }}
                  aria-label={`${p.sku} ${p.name}`}
                  className={`block w-full px-3 py-3 text-left transition-colors ${alreadyAdded ? 'bg-canvas' : 'hover:bg-surface-raised'}`}
                >
                  <span className="flex min-w-0 items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-mono text-xs text-text-secondary">{p.sku}</span>
                      <span className="ml-2 text-sm text-text-primary">{p.name}</span>
                    </span>
                    {alreadyAdded && (
                      <span className="shrink-0 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
                        {t('purchasing.added')}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-text-secondary">
                    {t('purchasing.stock')} {p.stock} · {t('purchasing.referenceCost')}{' '}
                    {catalogMoney(Number(p.supplierUnitCost ?? p.averageCost ?? 0))} ·{' '}
                    {t('purchasing.salePrice')} {catalogMoney(Number(p.unitPrice ?? 0))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  const totalsSection = (
    <section
      className="shrink-0 border-t border-border bg-surface-hover px-4 py-3"
      aria-labelledby={`${totalsHeadingId}-heading`}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={`${totalsHeadingId}-heading`} className={sectionHeadingClass}>
          {t('purchasing.orderTotals')}
        </h2>
        <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
          {currencyCode}
        </span>
      </div>
      {hasLines ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div className="flex items-center justify-between gap-2 text-text-secondary">
            <span>{t('sales.pos.subtotal')}</span>
            <span className="tabular-nums text-text-primary">{money(totals.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-text-secondary">
            <span>{t('purchasing.globalDiscountAmount')}</span>
            <span className="tabular-nums text-text-primary">
              -{money(totals.globalDiscountAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-text-secondary">
            <span>{t('localization.taxes')}</span>
            <span className="tabular-nums text-text-primary">{money(totals.taxAmount)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-text-secondary">
            <span>{t('purchasing.withholdingAmount')}</span>
            <span className="tabular-nums text-text-primary">
              -{money(totals.withholdingAmount)}
            </span>
          </div>
          {taxBreakdownLabel && (
            <p className="col-span-2 text-xs text-text-secondary">{taxBreakdownLabel}</p>
          )}
          <div className="col-span-2 flex items-center justify-between gap-3 border-t border-border pt-2">
            <span className="font-semibold text-text-primary">{t('sales.pos.total')}</span>
            <span className="text-xl font-bold tabular-nums text-accent">
              {money(totals.total)}
            </span>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <FormInput
            form={form}
            name="subtotal"
            label={t('sales.pos.subtotal')}
            type="number"
            min={0}
            step={0.01}
            inputMode="decimal"
          />
          <FormInput
            form={form}
            name="taxAmount"
            label={t('localization.taxes')}
            type="number"
            min={0}
            step={0.01}
            inputMode="decimal"
          />
          <FormInput
            form={form}
            name="globalDiscountRate"
            label={t('purchasing.globalDiscountRate')}
            type="number"
            min={0}
            max={100}
            step={0.01}
            inputMode="decimal"
          />
          <div className="flex items-center justify-between gap-3 border-t border-border pt-2 sm:col-span-2">
            <span className="font-semibold text-text-primary">{t('sales.pos.total')}</span>
            <span className="text-xl font-bold tabular-nums text-accent">
              {money(
                roundMoney(
                  (subtotal ?? 0) - (subtotal ?? 0) * (globalDiscountRate / 100) + (taxAmount ?? 0),
                ),
              )}
            </span>
          </div>
        </div>
      )}
    </section>
  );

  const linesSection = (
    <section
      id="order-lines"
      aria-labelledby={`${linesHeadingId}-heading`}
      className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface xl:min-h-[24rem]"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
        <h2 id={`${linesHeadingId}-heading`} className={sectionHeadingClass}>
          {t('purchasing.orderCartTitle')}
        </h2>
        <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
          {lines.length}
        </span>
      </div>
      {duplicateSkuNotice && (
        <output className="block border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent">
          {duplicateSkuNotice}
        </output>
      )}
      <div className="xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
        {hasLines ? (
          <div className="divide-y divide-border">
            {lines.map((line, index) => {
              const lineTotal = roundMoney(
                line.quantity * line.unitCost -
                  line.quantity * line.unitCost * ((line.discountRate ?? 0) / 100),
              );
              return (
                <article key={`${line.productId}:${index}`} className="space-y-3 px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="shrink-0 font-mono text-xs text-text-secondary">
                          {line.productSku}
                        </span>
                        <span className="truncate text-sm font-medium text-text-primary">
                          {line.productName}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            line.priceSource === 'LIST'
                              ? 'bg-accent-alpha text-accent'
                              : line.priceSource === 'MANUAL'
                                ? 'bg-warning/10 text-warning'
                                : 'bg-surface-raised text-text-secondary'
                          }`}
                        >
                          {line.priceSource === 'LIST'
                            ? t('purchasing.priceSourceList')
                            : t('purchasing.priceSourceManual')}
                        </span>
                        {line.priceSource === 'MANUAL' &&
                          !line.note?.trim() &&
                          !supplierQuoteReference.trim() && (
                            <span className="text-[10px] text-error">
                              {t('purchasing.priceSourceManualHint')}
                            </span>
                          )}
                        {line.listUnitCost != null &&
                          line.priceSource === 'MANUAL' &&
                          line.unitCost !== line.listUnitCost && (
                            <span className="text-[10px] text-text-secondary">
                              {t('purchasing.priceSourceList')}: {money(line.listUnitCost)}
                            </span>
                          )}
                        {line.priceSource === 'MANUAL' &&
                          line.referenceCost != null &&
                          line.referenceCost > 0 && (
                            <span className="text-[10px] text-text-secondary">
                              {t('purchasing.priceSourceFallbackHint')}:{' '}
                              {catalogMoney(line.referenceCost)}
                            </span>
                          )}
                        {line.priceSource === 'LIST' && line.minQuantity != null && (
                          <span className="text-[10px] text-text-secondary">
                            {t('purchasing.minimumQuantity')}: {formatNumber(line.minQuantity)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <span className="block text-xs text-text-secondary">
                          {t('sales.pos.subtotal')}
                        </span>
                        <span className="text-sm font-semibold tabular-nums text-text-primary">
                          {money(lineTotal)}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label={t('purchasing.removeLine').replace(
                          '{index}',
                          String(index + 1),
                        )}
                        onClick={() => removeLine(index)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-error/10 hover:text-error focus-visible:ring-2 focus-visible:ring-error"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <input
                    aria-label={`${t('purchasing.lineNote')} ${index + 1}`}
                    type="text"
                    value={line.note ?? ''}
                    onChange={(e) => updateLine(index, { note: e.target.value })}
                    placeholder={t('purchasing.lineNote')}
                    className={`w-full ${lineControlClass}`}
                  />
                  <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                    <label className="block min-w-0">
                      <span className="mb-1 block text-xs text-text-secondary">
                        {t('purchasing.warehouse')}
                      </span>
                      <select
                        aria-label={`${t('purchasing.warehouse')} ${index + 1}`}
                        value={line.warehouseId}
                        onChange={(e) => updateLine(index, { warehouseId: e.target.value })}
                        className={`w-full ${lineControlClass}`}
                      >
                        <option value="">--</option>
                        {line.warehouseId && !warehouses.some((w) => w.id === line.warehouseId) && (
                          <option value={line.warehouseId}>{line.warehouseId}</option>
                        )}
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block min-w-0">
                      <span className="mb-1 block text-xs text-text-secondary">
                        {t('purchasing.quantity')}
                      </span>
                      <span className="flex items-center gap-2">
                        <input
                          aria-label={`${t('purchasing.quantity')} ${index + 1}`}
                          aria-invalid={
                            (!allowsFractionalQuantity(line.unitOfMeasure) &&
                              !Number.isInteger(line.quantity)) ||
                            (line.priceSource === 'LIST' &&
                              line.minQuantity != null &&
                              line.quantity < line.minQuantity) ||
                            undefined
                          }
                          type="number"
                          min={allowsFractionalQuantity(line.unitOfMeasure) ? 0.0001 : 1}
                          inputMode="decimal"
                          step={allowsFractionalQuantity(line.unitOfMeasure) ? 0.0001 : 1}
                          value={line.quantity}
                          onChange={(e) => {
                            const quantity = Number(e.target.value);
                            if (
                              line.priceSource === 'LIST' &&
                              line.minQuantity != null &&
                              quantity < line.minQuantity
                            ) {
                              updateLine(index, { quantity, unitCost: 0, priceSource: 'MANUAL' });
                            } else if (
                              line.priceSource === 'MANUAL' &&
                              line.unitCost === 0 &&
                              line.listUnitCost != null &&
                              (line.minQuantity == null || quantity >= line.minQuantity)
                            ) {
                              updateLine(index, {
                                quantity,
                                unitCost: line.listUnitCost,
                                priceSource: 'LIST',
                              });
                            } else {
                              updateLine(index, { quantity });
                            }
                          }}
                          onBlur={(e) =>
                            updateLine(index, {
                              quantity: normalizeOrderQuantity(
                                Number(e.target.value),
                                line.unitOfMeasure,
                              ),
                            })
                          }
                          className={`w-20 min-w-0 ${lineControlClass}`}
                        />
                        <span
                          className="min-w-0 truncate text-xs text-text-secondary"
                          title={`1 ${line.unitOfMeasure} = ${line.conversionFactor} ${line.baseUnit}`}
                        >
                          {line.unitOfMeasure}
                        </span>
                      </span>
                    </label>
                    <div className="min-w-0">
                      <label className="block">
                        <span className="mb-1 block text-xs text-text-secondary">
                          {t('purchasing.unitCost')}
                        </span>
                        <input
                          aria-label={`${t('purchasing.unitCost')} ${index + 1}`}
                          type="number"
                          min={0.0001}
                          step={0.0001}
                          inputMode="decimal"
                          value={line.unitCost}
                          onChange={(e) =>
                            updateLine(index, {
                              unitCost: Number(e.target.value),
                              priceSource: 'MANUAL',
                            })
                          }
                          className={`w-full ${lineControlClass}`}
                        />
                      </label>
                      <label className="mt-2 block">
                        <span className="mb-1 block text-xs text-text-secondary">
                          {t('purchasing.discountPercent')}
                        </span>
                        <input
                          aria-label={`${t('purchasing.discountPercent')} ${index + 1}`}
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          inputMode="decimal"
                          value={line.discountRate ?? 0}
                          onChange={(e) =>
                            updateLine(index, { discountRate: Number(e.target.value) })
                          }
                          className={`w-full ${lineControlClass}`}
                        />
                      </label>
                    </div>
                    <div className="min-w-0">
                      <label className="block">
                        <span className="mb-1 block text-xs text-text-secondary">
                          {t('purchasing.taxPercent')}
                        </span>
                        <input
                          aria-label={`${t('purchasing.taxPercent')} ${index + 1}`}
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          inputMode="decimal"
                          value={lineTaxRates(line).salesRate}
                          onChange={(e) =>
                            updateLine(index, { taxRate: Number(e.target.value), taxes: undefined })
                          }
                          className={`w-full ${lineControlClass}`}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => openTaxEditor(index)}
                        className="mt-2 text-left text-xs text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                      >
                        {t('purchasing.configureTaxes')}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="flex min-h-44 flex-col items-center justify-center gap-2 px-6 py-8 text-center xl:h-full xl:min-h-0">
            <ShoppingCart size={22} className="text-text-secondary" aria-hidden="true" />
            <p className="max-w-sm text-sm text-text-secondary">{t('purchasing.orderCartEmpty')}</p>
          </div>
        )}
      </div>
      {totalsSection}
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border p-3">
        <button
          type="button"
          onClick={() => setActiveStep('supplier')}
          className="min-h-11 rounded-lg border border-border px-2 py-2 text-xs text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent sm:px-3 sm:text-sm"
        >
          {t('purchasing.backToSupplier')}
        </button>
        <button
          type="button"
          onClick={() => openCreateModal('draft')}
          className="min-h-11 rounded-lg border border-border px-2 py-2 text-xs text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent sm:px-3 sm:text-sm"
        >
          {t('purchasing.saveDraft')}
        </button>
        <button
          type="button"
          onClick={() => openCreateModal('pending')}
          className="min-h-11 rounded-lg bg-accent px-2 py-2 text-xs font-semibold text-on-accent transition-colors hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent sm:px-3 sm:text-sm"
        >
          {t('common.create')}
        </button>
        <button
          type="button"
          onClick={() => openCreateModal('issued')}
          className="min-h-11 rounded-lg border border-accent px-2 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent sm:px-3 sm:text-sm"
        >
          {t('purchasing.issueOrder')}
        </button>
      </div>
    </section>
  );

  const orderSteps = [
    { id: 'supplier' as const, label: t('purchasing.supplierStep') },
    { id: 'items' as const, label: t('purchasing.productsStep') },
  ];

  return (
    <div className="mx-auto flex h-full w-full max-w-none flex-col">
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border bg-canvas px-4 py-3 sm:px-6 lg:px-8">
        <div className="order-1 min-w-0 flex-1">
          <h1 className="page-title text-lg">{t('purchasing.createOrder')}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {t(
              activeStep === 'supplier'
                ? 'purchasing.supplierStepHint'
                : 'purchasing.productsStepHint',
            )}
          </p>
        </div>
        <nav
          aria-label={t('purchasing.orderSteps')}
          className="order-3 w-full lg:order-2 lg:w-96 lg:shrink-0"
        >
          <ol className="flex gap-2">
            {orderSteps.map((step, index) => {
              const isActive = activeStep === step.id;
              const isComplete = step.id === 'supplier' && activeStep === 'items';
              return (
                <li key={step.id} className="min-w-0 flex-1">
                  <button
                    type="button"
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => setActiveStep(step.id)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isActive
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border bg-surface text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        isActive || isComplete
                          ? 'bg-accent text-on-accent'
                          : 'bg-surface-raised text-text-secondary'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 truncate font-medium">{step.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <span className="order-2 shrink-0 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm tabular-nums text-text-secondary lg:order-3">
          {lines.length}
        </span>
      </div>

      <div
        ref={formScrollRef}
        className="min-h-0 flex-1 overflow-auto scroll-pt-4 scroll-pb-28 p-0"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
          noValidate
          aria-busy={createMutation.isPending}
          className="space-y-5 px-4 pt-4"
        >
          {serverError && (
            <div
              ref={errorSummaryRef}
              role="alert"
              tabIndex={-1}
              className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error focus:outline-none focus-visible:ring-2 focus-visible:ring-error"
            >
              <p className="font-semibold">{serverError}</p>
              {(vendorErrors.length > 0 || expectedDateErrors.length > 0) && (
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {vendorErrors.length > 0 && (
                    <li>
                      <a
                        href={`#${vendorInputId}`}
                        className="underline underline-offset-2 hover:text-error/80"
                      >
                        {t('purchasing.vendor')}
                      </a>
                    </li>
                  )}
                  {expectedDateErrors.length > 0 && (
                    <li>
                      <a
                        href="#expectedDate"
                        className="underline underline-offset-2 hover:text-error/80"
                      >
                        {t('purchasing.expectedDate')}
                      </a>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {activeStep === 'supplier' ? (
            headerSection
          ) : (
            <>
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                <dl className="grid min-w-0 flex-1 gap-x-6 gap-y-2 sm:grid-cols-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-text-secondary">
                      {t('purchasing.confirmSupplier')}
                    </dt>
                    <dd className="truncate text-sm font-medium text-text-primary">
                      {selectedVendor?.legalName || vendorId || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-secondary">
                      {t('purchasing.confirmExpectedDate')}
                    </dt>
                    <dd className="text-sm font-medium text-text-primary">{expectedDate || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-secondary">{t('purchasing.currency')}</dt>
                    <dd className="text-sm font-medium text-text-primary">{currencyCode}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={() => setActiveStep('supplier')}
                  className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {t('purchasing.editOrderDetails')}
                </button>
              </section>

              <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(360px,2fr)]">
                {referenceSection}
                {linesSection}
              </div>
            </>
          )}

          {activeStep === 'supplier' && (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 border-t border-border bg-canvas px-4 py-3 sm:px-6 lg:px-8">
              <button
                type="button"
                onClick={() => navigate('/purchasing')}
                className="min-h-11 rounded-lg border border-border px-4 py-2.5 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => setActiveStep('items')}
                className="min-h-11 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2"
              >
                {t('purchasing.continueToProducts')}
              </button>
            </div>
          )}
        </form>
      </div>

      {showVendorSuggestionsModal && (
        <Modal
          open
          onClose={() => setShowVendorSuggestionsModal(false)}
          title={t('purchasing.suggestedVendors')}
          size="md"
        >
          <p className="text-sm text-text-secondary">
            {t('purchasing.suggestedVendorsFor').replace('{product}', suggestedProductName)}
          </p>
          <div className="mt-4 max-h-[45vh] overflow-y-auto rounded-xl border border-border bg-canvas">
            {suggestedVendors.map((v) => (
              <button
                type="button"
                key={v.id}
                onClick={() => chooseSuggestedVendor(v)}
                aria-label={v.legalName}
                className="flex w-full items-center justify-between gap-3 border-b border-border px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm text-text-primary">{v.legalName}</span>
                  <span className="block truncate text-xs text-text-secondary">
                    {v.taxId}
                    {v.defaultCurrency ? ` · ${v.defaultCurrency}` : ''}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-xs text-text-secondary">
                    {v.deliveryDays != null
                      ? t('purchasing.deliveryDays').replace('{days}', String(v.deliveryDays))
                      : t('purchasing.deliveryUndefined')}
                  </span>
                  <span className="text-xs font-medium text-accent">
                    {t('purchasing.chooseSuggestedVendor')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {showCreateModal && (
        <Modal
          open
          onClose={() => setShowCreateModal(false)}
          title={t(
            submissionStatus === 'draft'
              ? 'purchasing.confirmSaveDraftTitle'
              : submissionStatus === 'issued'
                ? 'purchasing.confirmIssueOrderTitle'
                : 'purchasing.createOrderConfirmTitle',
          )}
          size="md"
        >
          <p className="text-sm text-text-secondary">
            {t(
              submissionStatus === 'draft'
                ? 'purchasing.confirmSaveDraftHint'
                : submissionStatus === 'issued'
                  ? 'purchasing.confirmIssueOrderHint'
                  : 'purchasing.createOrderConfirmHint',
            )}
          </p>
          <div className="mt-4 max-h-[45vh] overflow-y-auto rounded-xl border border-border bg-canvas">
            <div className="grid gap-3 border-b border-border px-4 py-3 sm:grid-cols-2">
              <div>
                <p className="text-xs uppercase tracking-wide text-text-secondary">
                  {t('purchasing.confirmSupplier')}
                </p>
                <p className="mt-0.5 text-sm font-medium text-text-primary">
                  {selectedVendor?.legalName || vendorId || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-text-secondary">
                  {t('purchasing.confirmExpectedDate')}
                </p>
                <p className="mt-0.5 text-sm font-medium text-text-primary">
                  {expectedDate || '—'}
                </p>
              </div>
            </div>
            {hasLines ? (
              <div>
                <div className="flex items-center justify-between border-b border-border px-4 py-2">
                  <p className="text-xs font-semibold text-text-primary">
                    {t('purchasing.orderLines')}
                  </p>
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
                    {lines.length}
                  </span>
                </div>
                <ul className="divide-y divide-border">
                  {lines.map((line, index) => (
                    <li
                      key={`${line.productId}:${index}`}
                      className="flex items-start justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-text-primary">
                          <span className="mr-2 font-mono text-xs text-text-secondary">
                            {line.productSku}
                          </span>
                          {line.productName}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {t('purchasing.quantity')}: {line.quantity}
                          {line.baseUnit ? ` ${line.baseUnit}` : ''}
                          {line.warehouseId && (
                            <>
                              <span className="mx-1.5">·</span>
                              {t('purchasing.warehouse')}:{' '}
                              {warehouses.find((w) => w.id === line.warehouseId)?.name ??
                                line.warehouseId}
                            </>
                          )}
                          <span className="mx-1.5">·</span>
                          {t('purchasing.unitCost')}: {money(line.unitCost)}
                          {line.taxRate > 0 && (
                            <>
                              <span className="mx-1.5">·</span>
                              {t('purchasing.taxPercent')}: {line.taxRate}%
                            </>
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs text-text-secondary">
                          {t('purchasing.confirmLineTotal')}
                        </p>
                        <p className="mt-0.5 text-sm font-medium tabular-nums text-text-primary">
                          {money(roundMoney(line.quantity * line.unitCost))}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="border-t border-border px-4 py-3">
              {!hasLines && (
                <p className="mb-2 text-xs font-semibold text-text-primary">
                  {t('purchasing.confirmManualTotals')}
                </p>
              )}
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('sales.pos.subtotal')}</dt>
                  <dd className="tabular-nums text-text-primary">
                    {money(confirmationTotals.subtotal)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('purchasing.globalDiscountAmount')}</dt>
                  <dd className="tabular-nums text-text-primary">
                    -{money(confirmationTotals.globalDiscountAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('localization.taxes')}</dt>
                  <dd className="tabular-nums text-text-primary">
                    {money(confirmationTotals.taxAmount)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('purchasing.withholdingAmount')}</dt>
                  <dd className="tabular-nums text-text-primary">
                    -{money(confirmationTotals.withholdingAmount)}
                  </dd>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-2 text-sm font-semibold">
                  <dt className="text-text-primary">{t('sales.pos.total')}</dt>
                  <dd className="tabular-nums text-text-primary">
                    {money(confirmationTotals.total)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="mt-4">
            <FormInput
              form={form}
              name="notes"
              label={t('purchasing.notesOptional')}
              multiline
              rows={3}
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="rounded-lg border border-border px-3 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void form.handleSubmit()}
              disabled={createMutation.isPending}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {createMutation.isPending
                ? t('common.loading')
                : t(
                    submissionStatus === 'draft'
                      ? 'purchasing.confirmSaveDraft'
                      : submissionStatus === 'issued'
                        ? 'purchasing.confirmIssueOrder'
                        : 'purchasing.confirmCreateOrder',
                  )}
            </button>
          </div>
        </Modal>
      )}

      {taxEditorIndex != null && (
        <Modal
          open
          onClose={() => setTaxEditorIndex(null)}
          title={t('purchasing.taxDetails')}
          size="md"
        >
          <div className="max-h-[45vh] space-y-2 overflow-y-auto">
            {(taxesQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-text-secondary">{t('purchasing.taxCatalogEmpty')}</p>
            ) : (
              (taxesQuery.data ?? []).map((tax) => {
                const taxType = taxTypeFromName(tax.name, false);
                const included = taxDraft.some((item) => item.taxType === taxType);
                return (
                  <label
                    key={tax.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm text-text-primary"
                  >
                    <span>
                      {tax.name} ({formatRate(Number(tax.rate ?? 0), 2)}%)
                    </span>
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={(event) => setCatalogTax(tax, event.target.checked)}
                      className="h-4 w-4 accent-accent"
                    />
                  </label>
                );
              })
            )}
          </div>
          <div className="mt-4 space-y-3 border-t border-border pt-4">
            {taxDraft.map((tax) => (
              <div
                key={tax.taxType}
                className="grid grid-cols-[1fr_90px_110px_32px] items-center gap-2 text-xs"
              >
                <span className="truncate font-mono text-text-primary" title={tax.taxType}>
                  {tax.taxType}
                </span>
                <input
                  aria-label={`${t('purchasing.taxPercent')} ${tax.taxType}`}
                  type="number"
                  min={0}
                  max={100}
                  step={0.01}
                  value={tax.percentage}
                  onChange={(event) =>
                    updateDraftTax(tax.taxType, { percentage: Number(event.target.value) })
                  }
                  className="w-full rounded-lg border border-border bg-canvas px-2 py-1.5 text-text-primary focus:border-accent focus:outline-none"
                />
                <Switch
                  isSelected={tax.isWithholding}
                  onChange={(isSelected) =>
                    updateDraftTax(tax.taxType, { isWithholding: isSelected })
                  }
                >
                  <Switch.Content className="flex cursor-pointer items-center gap-1.5 text-text-secondary">
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    <span>{t('purchasing.isWithholding')}</span>
                  </Switch.Content>
                </Switch>
                <button
                  type="button"
                  aria-label={`${t('purchasing.removeLine')} ${tax.taxType}`}
                  onClick={() =>
                    setTaxDraft((current) => current.filter((item) => item.taxType !== tax.taxType))
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-error/10 hover:text-error"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTaxEditorIndex(null)}
              className="rounded-lg border border-border px-3 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={saveTaxEditor}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90"
            >
              {t('purchasing.saveTaxes')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
