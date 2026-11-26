import { useState, useRef, useEffect, useDeferredValue, useMemo, useCallback, useId, type KeyboardEvent } from 'react';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Switch } from '@heroui/react';
import { X } from 'lucide-react';
import { Modal } from '@/core/components/Modal';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { Skeleton } from '@/core/components/Skeleton';
import { useForm, useStore } from '@tanstack/react-form';
import { useCreatePurchaseOrder } from '@/modules/purchases/hooks/usePurchaseOrders';
import { useVendors, type Vendor } from '@/shared/hooks/useVendors';
import { useInventoryProducts } from '@/modules/inventory/hooks/useInventoryList';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useTaxes, type Tax } from '@/modules/localization/hooks/useTaxes';
import { useLowStock } from '@/modules/inventory/hooks/useReorderPoints';
import { formatMoney, formatNumber, formatRate } from '@/shared/lib/format';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import type { InventoryProduct } from '@/modules/inventory/store/inventory-store';
import { useDefaultWarehouse, useWarehouses } from '@/modules/inventory/hooks/useWarehouses';
import { useCategories } from '@/shared/hooks/useCategories';
import {
  FormInput,
  FormSelect,
  applyServerErrors,
  fieldErrorMessages,
  resolveServerErrorMessage,
} from '@/shared/form';
import {
  allowsFractionalQuantity,
  normalizeOrderQuantity,
  purchaseOrderFormSchema,
  type PurchaseOrderFormValues,
} from '@/shared/validation/purchase-order';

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
  note?: string;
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
  const iva = taxes?.find((tax) =>
    !tax.isWithholding && (tax.taxType === 'IVA_DEBIT' || tax.taxType.toUpperCase().includes('IVA')));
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

function unitOfMeasureOptions(baseUnit?: string) {
  return Array.from(
    new Set([baseUnit, 'UND', 'KG', 'LT', 'M', 'M2', 'M3'].filter((unit): unit is string => Boolean(unit))),
  );
}

const lineControlClass =
  'min-h-11 rounded-lg border border-border bg-canvas px-2 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-inset xl:min-h-0 xl:py-1 xl:text-xs';
const panelClass = 'rounded-xl border border-border bg-surface p-4 sm:p-5';
const sectionHeadingClass = 'text-sm font-semibold text-text-primary';
const lineGridClass =
  'grid grid-cols-1 gap-3 px-4 py-3 xl:grid-cols-[minmax(160px,2fr)_minmax(104px,1fr)_88px_96px_104px_80px_40px] xl:items-center xl:gap-2 xl:py-2';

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
    lineAmounts.reduce((sum, line) => sum + line.net * (line.withholdingRate / 100), 0) * discountFactor,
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
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);

  const [duplicateSkuNotice, setDuplicateSkuNotice] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [taxEditorIndex, setTaxEditorIndex] = useState<number | null>(null);
  const [taxDraft, setTaxDraft] = useState<NonNullable<OrderLine['taxes']>>([]);
  const [submissionStatus, setSubmissionStatus] = useState<'draft' | 'pending' | 'issued'>('pending');
  const [vendorSearch, setVendorSearch] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [expectedDateDirty, setExpectedDateDirty] = useState(false);
  const [suggestedDays, setSuggestedDays] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [serverError, setServerError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showVendorSuggestionsModal, setShowVendorSuggestionsModal] = useState(false);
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
  const pendingVendorReconciliation = useRef<string | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const vendorInputId = useId();
  const vendorListId = useId();
  const productSearchId = useId();
  const totalsHeadingId = useId();
  const linesHeadingId = useId();
  const referenceHeadingId = useId();

  const productsQuery = useInventoryProducts(selectedVendor?.id);
  const products = productsQuery.data ?? [];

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
      if (submittedLines.some((line) => !allowsFractionalQuantity(line.baseUnit) && !Number.isInteger(line.quantity))) {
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
          currency: normalizeCurrency(value.currency ?? selectedVendor?.defaultCurrency, defaultCurrency),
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
  const currencyCode = normalizeCurrency(formCurrency ?? selectedVendor?.defaultCurrency, defaultCurrency);
  const officialRatesQuery = useCurrencyRates(currencyCode === baseCurrency ? undefined : currencyCode, baseCurrency);
  const officialRate = useMemo(() => {
    const rates = officialRatesQuery.data ?? [];
    return rates.find((rate) => rate.fromCurrency === currencyCode && rate.toCurrency === baseCurrency)?.rate ?? null;
  }, [officialRatesQuery.data, currencyCode, baseCurrency]);
  const money = (value: number) => formatMoney(value, currencyCode);
  const catalogMoney = (value: number) => formatMoney(value, defaultCurrency);

  const lines = useStore(form.store, (state) => (state.values.lines ?? []) as OrderLine[]);
  const globalDiscountRate = useStore(form.store, (state) => state.values.globalDiscountRate ?? 0);
  const totals = useMemo(
    () => calculateOrderTotals(lines, globalDiscountRate),
    [globalDiscountRate, lines],
  );
  const taxBreakdownLabel = [
    totals.taxBreakdown.iva > 0 ? `${t('purchasing.taxIva')} ${money(totals.taxBreakdown.iva)}` : null,
    totals.taxBreakdown.igtf > 0 ? `${t('purchasing.taxIgtf')} ${money(totals.taxBreakdown.igtf)}` : null,
    totals.taxBreakdown.other > 0 ? `${t('purchasing.taxOther')} ${money(totals.taxBreakdown.other)}` : null,
  ].filter(Boolean).join(' · ');

  const setLines = (updater: OrderLine[] | ((current: OrderLine[]) => OrderLine[])) => {
    const current = (form.getFieldValue('lines') ?? []) as OrderLine[];
    form.setFieldValue('lines', typeof updater === 'function' ? updater(current) : updater);
  };

  const vendorId = useStore(form.store, (state) => state.values.vendorId);
  const expectedDate = useStore(form.store, (state) => state.values.expectedDate);
  const subtotal = useStore(form.store, (state) => state.values.subtotal);
  const taxAmount = useStore(form.store, (state) => state.values.taxAmount);
  const manualRate = useStore(form.store, (state) => state.values.manualRate);
  const rateVariancePct = manualRate != null && officialRate
    ? (Math.abs(manualRate - officialRate) / officialRate) * 100
    : null;
  const vendorErrors = useStore(form.store, (state) =>
    fieldErrorMessages(state.fieldMeta.vendorId?.errors),
  );
  const expectedDateErrors = useStore(form.store, (state) =>
    fieldErrorMessages(state.fieldMeta.expectedDate?.errors),
  );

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
  }, [defaultWarehouse?.id, warehouses[0]?.id, lines]);

  const buildLine = (
    product: InventoryProduct,
    overrides?: { warehouseId?: string; quantity?: number },
  ): OrderLine => ({
    productId: product.id,
    productSku: product.sku,
    productName: product.name,
    warehouseId: overrides?.warehouseId || defaultWarehouse?.id || warehouses[0]?.id || '',
    quantity: normalizeOrderQuantity(overrides?.quantity ?? 1, product.baseUnit),
    unitCost: Number(product.supplierUnitCost ?? product.averageCost ?? 0),
    taxRate: Number(product.taxRate ?? 0),
    discountRate: 0,
    baseUnit: product.baseUnit,
    supplierId: product.supplierId ?? selectedVendor?.id ?? null,
    unitOfMeasure: product.baseUnit,
    note: '',
  });

  const addLine = (
    product: InventoryProduct,
    overrides?: { warehouseId?: string; quantity?: number },
  ) => {
    const line = buildLine(product, overrides);
    const currentLines = (form.getFieldValue('lines') ?? []) as OrderLine[];
    const isDuplicate = currentLines.some(
      (item) => item.productId === line.productId && item.warehouseId === line.warehouseId,
    );
    setDuplicateSkuNotice(
      isDuplicate ? t('purchasing.duplicateSkuMerged').replace('{sku}', line.productSku ?? '') : '',
    );
    setLines((current) => {
      const index = current.findIndex(
        (item) => item.productId === line.productId && item.warehouseId === line.warehouseId,
      );
      if (index < 0) return [...current, line];
      return current.map((item, i) =>
        i === index
          ? {
              ...item,
              quantity: normalizeOrderQuantity(item.quantity + line.quantity, line.baseUnit),
              unitCost: line.unitCost,
              taxRate: line.taxRate,
              discountRate: item.discountRate ?? 0,
              baseUnit: line.baseUnit,
              supplierId: line.supplierId,
              unitOfMeasure: item.unitOfMeasure ?? line.unitOfMeasure,
            }
          : item,
      );
    });
  };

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

  const filteredVendors = (vendors ?? []).filter((v: Vendor) =>
    v.legalName.toLowerCase().includes(deferredVendorSearch.toLowerCase()) ||
    v.taxId.toLowerCase().includes(deferredVendorSearch.toLowerCase())
  );

  const lowStockProductIds = useMemo(
    () => new Set((lowStockQuery.data ?? []).map((row) => row.productId)),
    [lowStockQuery.data],
  );
  const filteredProducts = products.filter((p) =>
    (!onlyLowStock || lowStockProductIds.has(p.id)) &&
    (p.name.toLowerCase().includes(deferredProductSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(deferredProductSearch.toLowerCase()))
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

  const selectVendor = useCallback((v: Vendor) => {
    if (v.id !== vendorId) {
      pendingVendorReconciliation.current = lines.length ? v.id : null;
      if (!lines.length) setProductSearch('');
    }
    form.setFieldValue('vendorId', v.id);
    form.setFieldValue('currency', normalizeCurrency(v.defaultCurrency, defaultCurrency));
    form.setFieldValue('supplierTaxIdValue', v.taxId ?? '');
    form.setFieldValue('supplierTaxIdCountry', /^[A-Z]{2}/.test(v.taxId ?? '') ? v.taxId.slice(0, 2) : 'VE');
    form.setFieldValue('supplierTaxIdType', /^[A-Z]/.test(v.taxId ?? '') ? v.taxId.charAt(0) : '');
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
  }, [defaultCurrency, expectedDateDirty, form, lines.length, vendorId]);

  useEffect(() => {
    if (selectedVendor?.defaultCurrency) return;
    form.setFieldValue('currency', defaultCurrency);
  }, [defaultCurrency, form, selectedVendor?.defaultCurrency]);

  useEffect(() => {
    const pendingVendorId = pendingVendorReconciliation.current;
    if (!pendingVendorId || pendingVendorId !== selectedVendor?.id) return;
    if (productsQuery.isFetching || productsQuery.data === undefined) return;
    pendingVendorReconciliation.current = null;
    const available = new Map(products.map((p) => [p.id, p]));
    const missingProducts = lines.filter((line) => !available.has(line.productId));
    setLines((current) =>
      current.flatMap((line) => {
        const product = available.get(line.productId);
        if (!product) return [];
        return [{
          ...line,
          unitCost: Number(product.supplierUnitCost ?? product.averageCost ?? 0),
          taxRate: Number(product.taxRate ?? 0),
          baseUnit: product.baseUnit,
          supplierId: product.supplierId ?? pendingVendorId,
        }];
      }),
    );
    if (missingProducts.length) setProductSearch('');
  }, [products, productsQuery.data, productsQuery.isFetching, selectedVendor?.id, lines]);

  const suggestVendorsForProduct = useCallback((product: InventoryProduct) => {
    const category = (categories ?? []).find((c: any) => c.name === product.category);
    setSuggestedCategoryId(category?.id ?? null);
    setSuggestedProductName(product.name);
  }, [categories]);

  const suggestedVendors = useMemo(() => suggestedCategoryId
    ? (vendors ?? []).filter((v: Vendor) =>
        v.id !== vendorId && Array.isArray(v.categoryIds) && v.categoryIds.includes(suggestedCategoryId))
    : [], [suggestedCategoryId, vendors, vendorId]);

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
    const resolved: Array<{ product: InventoryProduct; quantity: number; warehouseId?: string }> = [];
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
    for (const item of resolved) {
      addLine(item.product, { quantity: item.quantity, warehouseId: item.warehouseId });
    }
  }, [searchParams, products, addLine]);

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
      const withoutCurrent = current.filter((item) => item.taxType !== taxType && item.taxType !== taxTypeFromName(tax.name, true));
      if (!included) return withoutCurrent;
      return [
        ...withoutCurrent,
        { taxType, percentage: Number(tax.rate ?? 0), isWithholding: false, base: 'LINE' },
      ];
    });
  };

  const updateDraftTax = (taxType: string, patch: Partial<NonNullable<OrderLine['taxes']>[number]>) => {
    setTaxDraft((current) =>
      current.map((item) => {
        if (item.taxType !== taxType) return item;
        const next = { ...item, ...patch };
        if (patch.isWithholding !== undefined && patch.isWithholding !== item.isWithholding && /IVA/.test(item.taxType)) {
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
      <h2 id={`${vendorInputId}-heading`} className={`mb-4 ${sectionHeadingClass}`}>
        {t('purchasing.orderHeader')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field name="vendorId">
          {() => (
            <div className="relative min-w-0" ref={vendorRef}>
              <label htmlFor={vendorInputId} className="mb-1 block text-xs font-medium text-text-secondary">
                {t('purchasing.vendor')}
              </label>
              <div className="relative">
                <input
                  id={vendorInputId}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls={vendorListId}
                  aria-expanded={showVendorDropdown}
                  aria-activedescendant={activeVendorIndex >= 0 ? `${vendorListId}-${activeVendorIndex}` : undefined}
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
                  role="listbox"
                  className="absolute inset-x-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
                >
                  {vendorsQuery.isPending ? (
                    <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-text-secondary">
                      <Skeleton className="h-3 w-3 rounded-full" /> {t('common.loading')}
                    </div>
                  ) : vendorsQuery.isError ? (
                    <ReadErrorAlert error={vendorsQuery.error} onRetry={() => void vendorsQuery.refetch()} className="p-3" />
                  ) : filteredVendors.length === 0 ? (
                    <p className="px-3 py-2.5 text-sm text-text-secondary">{t('purchasing.noResults')}</p>
                  ) : (
                    filteredVendors.map((v, index) => (
                      <button
                        type="button"
                        key={v.id}
                        onMouseEnter={() => setActiveVendorIndex(index)}
                        onClick={() => selectVendor(v)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${index === activeVendorIndex ? 'bg-accent/10 text-accent' : 'text-text-primary hover:bg-surface-raised'}`}
                      >
                        <span
                          role="option"
                          aria-selected={index === activeVendorIndex}
                          id={`${vendorListId}-${index}`}
                          className="flex w-full items-center justify-between gap-3"
                        >
                          <span className="min-w-0">
                            <span className="block truncate">{v.legalName}</span>
                            <span className="block truncate text-xs text-text-secondary">{v.taxId}</span>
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
              {!expectedDateDirty && suggestedDays != null && (
                <p className="mt-2 text-xs text-text-secondary">
                  {t('purchasing.expectedDateSuggested').replace('{days}', String(suggestedDays))}
                </p>
              )}
            </div>
          )}
        </form.Field>
        <form.Field name="expectedDate">
          {(field) => (
            <div>
              <label htmlFor={field.name} className="mb-1 block text-xs font-medium text-text-secondary">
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
            </div>
          )}
        </form.Field>
        <FormSelect
          form={form}
          name="currency"
          label={t('purchasing.currency')}
          options={currencyOptions}
        />
        <form.Field name="manualRate">
          {(field) => (
            <div>
              <label htmlFor={field.name} className="mb-1 block text-xs font-medium text-text-secondary">
                {t('purchasing.manualRate')}
              </label>
              <input
                id={field.name}
                type="number"
                min={0}
                step="any"
                value={(field.state.value as number | undefined) ?? ''}
                onChange={(event) => field.handleChange(event.target.value === '' ? undefined : Number(event.target.value))}
                onBlur={field.handleBlur}
                className="min-h-11 w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 xl:min-h-0"
              />
              {officialRate != null && (
                <p className="mt-1 text-xs text-text-secondary">
                  {t('purchasing.officialRate')}: {formatRate(officialRate)}
                </p>
              )}
              {rateVariancePct != null && (
                <span
                  role="status"
                  className={`mt-1 inline-flex rounded px-2 py-0.5 text-xs ${rateVariancePct > 5 ? 'bg-error/10 text-error' : 'bg-surface-raised text-text-secondary'}`}
                >
                  {t('purchasing.rateVarianceWarning').replace('{pct}', formatNumber(rateVariancePct, 2))}
                </span>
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
              <label htmlFor={field.name} className="mb-1 block text-xs font-medium text-text-secondary">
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
      <div className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormInput form={form} name="issueDate" label={t('purchasing.issueDate')} type="date" required />
        <FormInput form={form} name="supplierTaxIdValue" label={t('purchasing.supplierTaxId')} />
        <FormInput form={form} name="supplierTaxIdCountry" label={t('purchasing.supplierTaxIdCountry')} maxLength={2} />
        <FormInput form={form} name="supplierTaxIdType" label={t('purchasing.supplierTaxIdType')} />
        <FormInput form={form} name="supplierFiscalCondition" label={t('purchasing.supplierFiscalCondition')} />
        <FormInput form={form} name="paymentTerms" label={t('purchasing.paymentTerms')} />
        <FormInput form={form} name="supplierQuoteReference" label={t('purchasing.supplierQuoteReference')} />
        <FormInput form={form} name="supplierNotes" label={t('purchasing.supplierNotes')} multiline rows={2} />
        <FormInput form={form} name="internalNotes" label={t('purchasing.internalNotes')} multiline rows={2} />
      </div>
      {suggestedCategoryId && suggestedVendors.length > 0 && (
        <div className="mt-4 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-text-primary">{t('purchasing.suggestedVendors')}</h3>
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
    </section>
  );

  const referenceSection = (
    <section className={panelClass} aria-labelledby={`${referenceHeadingId}-heading`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${referenceHeadingId}-heading`} className={sectionHeadingClass}>
          {t('purchasing.referenceProducts')}
        </h2>
        <span className="text-xs text-text-secondary">{filteredProducts.length}</span>
      </div>
      <div>
        <label htmlFor={productSearchId} className="mb-1 block text-xs font-medium text-text-secondary">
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
      <div className="mt-3 max-h-none overflow-y-auto rounded-xl border border-border bg-canvas xl:max-h-80">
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
          <p className="px-3 py-6 text-center text-sm text-text-secondary">{t('purchasing.noResults')}</p>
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
                    {t('purchasing.stock')} {p.stock} · {t('purchasing.referenceCost')} {catalogMoney(Number(p.supplierUnitCost ?? p.averageCost ?? 0))} · {t('purchasing.salePrice')} {catalogMoney(Number(p.unitPrice ?? 0))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  const linesSection = hasLines ? (
    <section
      id="order-lines"
      aria-labelledby={`${linesHeadingId}-heading`}
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 id={`${linesHeadingId}-heading`} className={sectionHeadingClass}>
          {t('purchasing.orderLines')}
        </h2>
        <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
          {lines.length}
        </span>
      </div>
      {duplicateSkuNotice && (
        <p
          role="status"
          className="border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs text-accent"
        >
          {duplicateSkuNotice}
        </p>
      )}
      <div className="hidden grid-cols-[minmax(160px,2fr)_minmax(104px,1fr)_88px_96px_104px_80px_40px] gap-2 border-b border-border bg-surface px-4 py-2 text-xs text-text-secondary xl:grid">
        <span>{t('purchasing.items')}</span>
        <span>{t('purchasing.warehouse')}</span>
        <span>{t('purchasing.quantity')}</span>
        <span>{t('purchasing.unitCost')}</span>
        <span>{t('purchasing.taxPercent')}</span>
        <span className="text-right">{t('sales.pos.subtotal')}</span>
        <span />
      </div>
      <div className="divide-y divide-border">
        {lines.map((line, index) => (
          <div key={`${line.productId}:${index}`} className={lineGridClass}>
            <div className="min-w-0">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="shrink-0 font-mono text-xs text-text-secondary">{line.productSku}</span>
                <span className="truncate text-sm text-text-primary">{line.productName}</span>
              </div>
              <input
                aria-label={`${t('purchasing.lineNote')} ${index + 1}`}
                type="text"
                value={line.note ?? ''}
                onChange={(e) => updateLine(index, { note: e.target.value })}
                placeholder={t('purchasing.lineNote')}
                className={`mt-2 w-full ${lineControlClass}`}
              />
            </div>
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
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
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
                {t('purchasing.quantity')}
              </span>
              <div className="flex items-center gap-2">
                <input
                  aria-label={`${t('purchasing.quantity')} ${index + 1}`}
                  aria-invalid={(!allowsFractionalQuantity(line.baseUnit) && !Number.isInteger(line.quantity)) || undefined}
                  type="number" min={1} inputMode="decimal"
                  step={allowsFractionalQuantity(line.baseUnit) ? 0.01 : 1}
                  value={line.quantity}
                  onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                  onBlur={(e) => updateLine(index, {
                    quantity: normalizeOrderQuantity(Number(e.target.value), line.baseUnit),
                  })}
                  className={`w-16 min-w-0 shrink-0 ${lineControlClass}`}
                />
                <select
                  aria-label={`${t('purchasing.unitOfMeasure')} ${index + 1}`}
                  value={line.unitOfMeasure ?? line.baseUnit ?? ''}
                  onChange={(e) => updateLine(index, { unitOfMeasure: e.target.value })}
                  className={`w-16 min-w-0 shrink-0 ${lineControlClass}`}
                >
                  {unitOfMeasureOptions(line.baseUnit).map((unit) => (
                    <option key={unit} value={unit}>{unit}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
                {t('purchasing.unitCost')}
              </span>
              <input
                aria-label={`${t('purchasing.unitCost')} ${index + 1}`}
                type="number" min={0} step={0.01} inputMode="decimal"
                  value={line.unitCost}
                  onChange={(e) => updateLine(index, { unitCost: Number(e.target.value) })}
                  className={`w-full ${lineControlClass}`}
                />
                <input
                  aria-label={`${t('purchasing.discountPercent')} ${index + 1}`}
                  type="number"
                  min={0}
                  max={100}
                  step={0.01}
                  inputMode="decimal"
                  value={line.discountRate ?? 0}
                  onChange={(e) => updateLine(index, { discountRate: Number(e.target.value) })}
                  className={`mt-2 w-full ${lineControlClass}`}
                />
            </div>
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
                {t('purchasing.taxPercent')}
              </span>
              <input
                aria-label={`${t('purchasing.taxPercent')} ${index + 1}`}
                type="number" min={0} max={100} step={1} inputMode="decimal"
                value={lineTaxRates(line).salesRate}
                onChange={(e) => updateLine(index, { taxRate: Number(e.target.value), taxes: undefined })}
                className={`w-full ${lineControlClass}`}
              />
              <button
                type="button"
                onClick={() => openTaxEditor(index)}
                className="mt-1 text-left text-[11px] text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                {t('purchasing.configureTaxes')}
              </button>
            </div>
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
                {t('sales.pos.subtotal')}
              </span>
              <span className="block text-left text-sm tabular-nums text-text-primary xl:text-right">
                {money(roundMoney(
                  line.quantity * line.unitCost -
                    line.quantity * line.unitCost * ((line.discountRate ?? 0) / 100),
                ))}
              </span>
            </div>
            <div className="flex xl:justify-end">
              <span className="mb-1 block text-xs text-text-secondary xl:sr-only">
                {t('purchasing.removeLine')}
              </span>
              <button
                type="button"
                aria-label={t('purchasing.removeLine').replace('{index}', String(index + 1))}
                onClick={() => removeLine(index)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-error/10 hover:text-error focus-visible:ring-2 focus-visible:ring-error xl:h-8 xl:w-8"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  ) : null;

  const totalsSection = (
    <section className={panelClass} aria-labelledby={`${totalsHeadingId}-heading`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={`${totalsHeadingId}-heading`} className={sectionHeadingClass}>
          {t('purchasing.orderTotals')}
        </h2>
        <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
          {currencyCode}
        </span>
      </div>
      {hasLines ? (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <p className="text-xs text-text-secondary">{t('sales.pos.subtotal')}</p>
            <p className="mt-1 text-base font-medium tabular-nums text-text-primary">{money(totals.subtotal)}</p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.globalDiscountAmount')}</p>
            <p className="mt-1 text-base font-medium tabular-nums text-text-primary">
              -{money(totals.globalDiscountAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('localization.taxes')}</p>
            <p className="mt-1 text-base font-medium tabular-nums text-text-primary">{money(totals.taxAmount)}</p>
            {taxBreakdownLabel && (
              <p className="mt-0.5 text-xs text-text-secondary">{taxBreakdownLabel}</p>
            )}
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('purchasing.withholdingAmount')}</p>
            <p className="mt-1 text-base font-medium tabular-nums text-text-primary">
              -{money(totals.withholdingAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">{t('sales.pos.total')}</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">{money(totals.total)}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput form={form} name="subtotal" label={t('sales.pos.subtotal')} type="number" min={0} step={0.01} inputMode="decimal" />
            <FormInput form={form} name="taxAmount" label={t('localization.taxes')} type="number" min={0} step={0.01} inputMode="decimal" />
            <FormInput form={form} name="globalDiscountRate" label={t('purchasing.globalDiscountRate')} type="number" min={0} max={100} step={0.01} inputMode="decimal" />
          </div>
          <div className="flex items-center justify-between border-t border-border pt-3">
            <span className="text-sm text-text-secondary">{t('sales.pos.total')}</span>
            <span className="text-base font-semibold tabular-nums text-text-primary">
              {money(roundMoney(
                (subtotal ?? 0) - (subtotal ?? 0) * (globalDiscountRate / 100) + (taxAmount ?? 0),
              ))}
            </span>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-none flex-col">
      <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-canvas px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <h1 className="page-title text-lg">{t('purchasing.createOrder')}</h1>
          <p className="mt-1 text-sm text-text-secondary">{t('purchasing.createOrderHint')}</p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm tabular-nums text-text-secondary">
          {lines.length}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto scroll-pt-4 scroll-pb-28 p-0">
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
                      <a href={`#${vendorInputId}`} className="underline underline-offset-2 hover:text-error/80">
                        {t('purchasing.vendor')}
                      </a>
                    </li>
                  )}
                  {expectedDateErrors.length > 0 && (
                    <li>
                      <a href="#expectedDate" className="underline underline-offset-2 hover:text-error/80">
                        {t('purchasing.expectedDate')}
                      </a>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {headerSection}

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5">
              {referenceSection}
              {linesSection}
            </div>
            <aside className="space-y-5">
              {totalsSection}
            </aside>
          </div>

          <div className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t border-border bg-canvas px-4 py-3 sm:px-6 lg:px-8">
            <button type="button" onClick={() => navigate('/purchasing')} className="min-h-11 rounded-lg border border-border px-4 py-2.5 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2">
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('draft')}
              className="min-h-11 rounded-lg border border-border px-4 py-2.5 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2"
            >
              {t('purchasing.saveDraft')}
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('pending')}
              className="min-h-11 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2"
            >
              {t('common.create')}
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('issued')}
              className="min-h-11 rounded-lg border border-accent px-4 py-2.5 text-sm font-semibold text-accent transition-colors hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent xl:min-h-0 xl:py-2"
            >
              {t('purchasing.issueOrder')}
            </button>
          </div>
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
                    {v.taxId}{v.defaultCurrency ? ` · ${v.defaultCurrency}` : ''}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-xs text-text-secondary">
                    {v.deliveryDays != null
                      ? t('purchasing.deliveryDays').replace('{days}', String(v.deliveryDays))
                      : t('purchasing.deliveryUndefined')}
                  </span>
                  <span className="text-xs font-medium text-accent">{t('purchasing.chooseSuggestedVendor')}</span>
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
                <p className="text-xs uppercase tracking-wide text-text-secondary">{t('purchasing.confirmSupplier')}</p>
                <p className="mt-0.5 text-sm font-medium text-text-primary">{selectedVendor?.legalName || vendorId || '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-text-secondary">{t('purchasing.confirmExpectedDate')}</p>
                <p className="mt-0.5 text-sm font-medium text-text-primary">{expectedDate || '—'}</p>
              </div>
            </div>
            {hasLines ? (
              <div>
                <div className="flex items-center justify-between border-b border-border px-4 py-2">
                  <p className="text-xs font-semibold text-text-primary">{t('purchasing.orderLines')}</p>
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-text-secondary">
                    {lines.length}
                  </span>
                </div>
                <ul className="divide-y divide-border">
                  {lines.map((line, index) => (
                    <li key={`${line.productId}:${index}`} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-text-primary">
                          <span className="mr-2 font-mono text-xs text-text-secondary">{line.productSku}</span>
                          {line.productName}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {t('purchasing.quantity')}: {line.quantity}{line.baseUnit ? ` ${line.baseUnit}` : ''}
                          {line.warehouseId && (
                            <>
                              <span className="mx-1.5">·</span>
                              {t('purchasing.warehouse')}: {warehouses.find((w) => w.id === line.warehouseId)?.name ?? line.warehouseId}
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
                        <p className="text-xs text-text-secondary">{t('purchasing.confirmLineTotal')}</p>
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
                <p className="mb-2 text-xs font-semibold text-text-primary">{t('purchasing.confirmManualTotals')}</p>
              )}
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('sales.pos.subtotal')}</dt>
                  <dd className="tabular-nums text-text-primary">{money(confirmationTotals.subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('purchasing.globalDiscountAmount')}</dt>
                  <dd className="tabular-nums text-text-primary">-{money(confirmationTotals.globalDiscountAmount)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('localization.taxes')}</dt>
                  <dd className="tabular-nums text-text-primary">{money(confirmationTotals.taxAmount)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-secondary">{t('purchasing.withholdingAmount')}</dt>
                  <dd className="tabular-nums text-text-primary">-{money(confirmationTotals.withholdingAmount)}</dd>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-2 text-sm font-semibold">
                  <dt className="text-text-primary">{t('sales.pos.total')}</dt>
                  <dd className="tabular-nums text-text-primary">{money(confirmationTotals.total)}</dd>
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
              autoFocus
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
                  <label key={tax.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm text-text-primary">
                    <span>{tax.name} ({formatRate(Number(tax.rate ?? 0), 2)}%)</span>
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
              <div key={tax.taxType} className="grid grid-cols-[1fr_90px_110px_32px] items-center gap-2 text-xs">
                <span className="truncate font-mono text-text-primary" title={tax.taxType}>{tax.taxType}</span>
                <input
                  aria-label={`${t('purchasing.taxPercent')} ${tax.taxType}`}
                  type="number"
                  min={0}
                  max={100}
                  step={0.01}
                  value={tax.percentage}
                  onChange={(event) => updateDraftTax(tax.taxType, { percentage: Number(event.target.value) })}
                  className="w-full rounded-lg border border-border bg-canvas px-2 py-1.5 text-text-primary focus:border-accent focus:outline-none"
                />
                <Switch
                  isSelected={tax.isWithholding}
                  onChange={(isSelected) => updateDraftTax(tax.taxType, { isWithholding: isSelected })}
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
                  onClick={() => setTaxDraft((current) => current.filter((item) => item.taxType !== tax.taxType))}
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
