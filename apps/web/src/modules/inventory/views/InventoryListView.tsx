import { Drawer } from '@heroui/react';
import { useForm, useStore } from '@tanstack/react-form';
import { useQueryClient, useIsFetching } from '@tanstack/react-query';
import { ChevronRight, Image as ImageIcon, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { usePermission } from '@/core/auth/usePermission';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { toastService } from '@/core/services/toast-service';
import { useTaxes } from '@/modules/localization/hooks/useTaxes';
import {
  FormInput,
  FormSelect,
  FormCombobox,
  applyServerErrors,
  resolveServerErrorMessage,
} from '@/shared/form';
import { FormCheckbox } from '@/shared/form/form-checkbox';
import { useCategories } from '@/shared/hooks/useCategories';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import { brandFormSchema } from '@/shared/validation/brand';
import { categoryFormSchema } from '@/shared/validation/category';
import { productFormSchema, productDefaults, productPayload } from '@/shared/validation/product';

import { InventorySummaryCards } from '../components/InventorySummaryCards';
import { ProductImagePicker } from '../components/ProductImagePicker';
import { useBrands, useCreateBrand } from '../hooks/useBrands';
import { useCreateCategory } from '../hooks/useCreateCategory';
import { useCreateProduct } from '../hooks/useCreateProduct';
import { useInventoryList } from '../hooks/useInventoryList';
import { useProductSuppliers } from '../hooks/useProduct';
import {
  useProductImages,
  useUploadProductImages,
  type ProductImage,
} from '../hooks/useProductImage';
import { useInventoryStore, type InventoryProduct } from '../store/inventory-store';

export function InventoryListView() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const refreshing = useIsFetching({ queryKey: ['inventory'] }) > 0;
  const canCreate = usePermission('inventory:product:create');
  const canCreateCategory = usePermission('inventory:category:create');
  const canCreateBrand = usePermission('inventory:brand:create');
  const currency = useReferenceCurrency();
  const suppliers = useProductSuppliers();
  const {
    filter,
    setFilter,
    categoryFilter,
    setCategoryFilter,
    brandFilter,
    setBrandFilter,
    statusFilter,
    setStatusFilter,
    sortColumn,
    sortDirection,
    setSort,
    page,
    pageSize,
    setPage,
    setPageSize,
  } = useInventoryStore();
  const {
    items: products,
    total,
    isLoading: loading,
    isError: listError,
    error: listReadError,
    refetch: refetchInventory,
  } = useInventoryList();
  const createProduct = useCreateProduct();
  const uploadProductImages = useUploadProductImages();
  const { data: categories = [] } = useCategories();
  const createCategory = useCreateCategory();
  const { data: taxes } = useTaxes();
  const vatTaxes = (taxes ?? []).filter((tax) => tax.type === 'VAT' && tax.isActive);
  const { data: brands = [] } = useBrands();
  const createBrand = useCreateBrand();

  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [showCatForm, setShowCatForm] = useState(false);
  const [groupByCategory, setGroupByCategory] = useState(false);
  const [showBrandForm, setShowBrandForm] = useState(false);
  const [productImages, setProductImages] = useState<File[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const form = useForm({
    defaultValues: { ...productDefaults },
    validators: { onSubmit: productFormSchema },
    onSubmit: async ({ value }) => {
      if (!canCreate || createProduct.isPending || uploadProductImages.isPending) return;
      setError(null);
      try {
        const created = await createProduct.mutateAsync(productPayload(value));
        if (productImages.length && created?.id) {
          try {
            await uploadProductImages.mutateAsync({ id: created.id, files: productImages });
          } catch {
            toastService.error(t('inventory.product.imageUploadError'));
            navigate(`/inventory/${created.id}`);
          }
        }
        form.reset();
        categoryForm.reset();
        brandForm.reset();
        setShowCatForm(false);
        setShowBrandForm(false);
        setProductImages([]);
        setShowForm(false);
      } catch (err) {
        setError(
          resolveServerErrorMessage(applyServerErrors(form, err), t('common.saveUnconfirmed')),
        );
      }
    },
  });
  const values = useStore(form.store, (state) => state.values);
  const submitting = useStore(form.store, (state) => state.isSubmitting);
  const categoryForm = useForm({
    defaultValues: { name: '', parentId: '' },
    validators: { onSubmit: categoryFormSchema },
    onSubmit: async ({ value }) => {
      if (!canCreateCategory) return;
      setInlineError(null);
      try {
        const created = await createCategory.mutateAsync({ name: value.name.trim() });
        form.setFieldValue('categoryId', created.id);
        categoryForm.reset();
        setShowCatForm(false);
      } catch (err) {
        setInlineError(
          resolveServerErrorMessage(
            applyServerErrors(categoryForm, err),
            t('inventory.categoryView.createError'),
          ),
        );
      }
    },
  });
  const brandForm = useForm({
    defaultValues: { name: '' },
    validators: { onSubmit: brandFormSchema },
    onSubmit: async ({ value }) => {
      if (!canCreateBrand) return;
      setInlineError(null);
      try {
        const created = await createBrand.mutateAsync({ name: value.name.trim() });
        form.setFieldValue('brandId', created.id);
        brandForm.reset();
        setShowBrandForm(false);
      } catch (err) {
        setInlineError(
          resolveServerErrorMessage(
            applyServerErrors(brandForm, err),
            t('inventory.brandView.createError'),
          ),
        );
      }
    },
  });

  useEffect(() => {
    setSelectedProductIds(new Set());
  }, [
    page,
    pageSize,
    filter,
    categoryFilter,
    brandFilter,
    statusFilter,
    sortColumn,
    sortDirection,
  ]);

  const gridSelection = {
    getRowKey: (row: InventoryProduct) => row.id,
    isSelected: (row: InventoryProduct) => selectedProductIds.has(row.id),
    onToggleRow: (row: InventoryProduct) =>
      setSelectedProductIds((previous) => {
        const next = new Set(previous);
        if (next.has(row.id)) next.delete(row.id);
        else next.add(row.id);
        return next;
      }),
    onToggleAll: (rows: InventoryProduct[]) =>
      setSelectedProductIds((previous) => {
        const next = new Set(previous);
        const allSelected = rows.length > 0 && rows.every((row) => next.has(row.id));
        for (const row of rows) {
          if (allSelected) next.delete(row.id);
          else next.add(row.id);
        }
        return next;
      }),
    selectAllLabel: t('inventory.product.selectAll'),
    getRowLabel: (row: InventoryProduct) =>
      t('inventory.product.selectRow').replace('{product}', row.name),
  };

  const columns: GridColumn<InventoryProduct>[] = [
    {
      key: 'image',
      label: t('inventory.product.image'),
      width: 64,
      align: 'center',
      render: (_value, row) => {
        const productRow = row as InventoryProduct & {
          images?: Array<ProductImage | string>;
          imageUrl?: string | null;
        };
        const legacyUrl = productRow.imageUrl;
        const rowImages = productRow.images?.length
          ? productRow.images
          : legacyUrl
            ? [legacyUrl]
            : undefined;
        return <ProductImageCell productId={row.id} productName={row.name} rowImages={rowImages} />;
      },
    },
    {
      key: 'name',
      label: t('inventory.product.name'),
      width: 220,
      sortable: true,
      render: (_value, row) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium" title={row.name}>
            {row.name}
          </span>
          <span
            className="block truncate text-[11px] font-normal text-text-secondary"
            title={row.sku}
          >
            {row.sku}
          </span>
        </span>
      ),
    },
    { key: 'category', label: t('inventory.categories'), width: 140 },
    { key: 'stock', label: t('inventory.stock'), width: 100, align: 'right' },
    {
      key: 'averageCost',
      label: t('inventory.product.cost'),
      width: 120,
      align: 'right',
      sortable: true,
      render: (value) => formatMoney(Number(value), currency),
    },
    {
      key: 'unitPrice',
      label: t('inventory.product.price'),
      width: 120,
      align: 'right',
      sortable: true,
      render: (value) => formatMoney(Number(value), currency),
    },
    {
      key: 'isActive',
      label: t('inventory.product.isActive'),
      width: 100,
      render: (_v, row) => (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            row.isActive ? 'bg-success/10 text-success' : 'bg-text-muted/10 text-text-secondary'
          }`}
        >
          {row.isActive
            ? t('inventory.product.statusActive')
            : t('inventory.product.statusInactive')}
        </span>
      ),
    },
  ];

  const handleCreate = () => void form.handleSubmit();

  const productFields = (
    <form
      id="create-product"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        handleCreate();
      }}
      className="space-y-6"
    >
      <fieldset disabled={submitting} className="space-y-4">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {t('inventory.product.groupIdentity')}
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            form={form}
            name="sku"
            label={t('inventory.product.sku')}
            id="product-sku"
            required
          />
          <div>
            <FormInput
              form={form}
              name="barcode"
              label={t('inventory.product.barcode')}
              id="product-barcode"
              description={t('inventory.product.barcodeHint')}
              placeholder={t('inventory.product.barcodePlaceholder')}
            />
            <button
              type="button"
              disabled={!values.sku.trim()}
              onClick={() => form.setFieldValue('barcode', values.sku.trim())}
              className="mt-1 text-xs text-accent hover:underline disabled:opacity-50"
            >
              {t('inventory.product.generateFromSku')}
            </button>
          </div>
          <FormInput
            form={form}
            name="name"
            label={t('inventory.product.name')}
            id="product-name"
            required
          />
          <FormInput
            form={form}
            name="supplierSku"
            label={t('inventory.product.supplierRef')}
            id="product-supplier-ref"
          />
          <FormCombobox
            form={form}
            name="primarySupplierId"
            label={t('inventory.product.supplier')}
            options={(suppliers.data ?? []).map((supplier) => ({
              id: supplier.id,
              name: supplier.legalName,
            }))}
            className="sm:col-span-2"
          />
          <div className="sm:col-span-2">
            <div className="flex items-end gap-2">
              <FormCombobox
                form={form}
                name="categoryId"
                label={t('inventory.categories')}
                id="product-category"
                options={(categories ?? []).map((category) => ({
                  id: category.id,
                  name: category.name,
                }))}
                placeholder={t('common.select')}
                className="flex-1"
              />
              {canCreateCategory && (
                <button
                  type="button"
                  onClick={() => setShowCatForm(!showCatForm)}
                  aria-label={t('inventory.product.newCategoryPlaceholder')}
                  aria-expanded={showCatForm}
                  className="rounded-lg bg-accent px-3 py-2 text-on-accent hover:bg-accent-hover"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            {showCatForm && (
              <div className="mt-2 flex items-start gap-2">
                <FormInput
                  form={categoryForm}
                  name="name"
                  ariaLabel={t('inventory.product.newCategoryPlaceholder')}
                  placeholder={t('inventory.product.newCategoryPlaceholder')}
                  className="flex-1"
                />
                <button
                  type="button"
                  onClick={() => void categoryForm.handleSubmit()}
                  disabled={createCategory.isPending}
                  className="rounded-lg bg-accent px-3 py-2 text-sm text-on-accent disabled:opacity-50"
                >
                  {t('common.save')}
                </button>
              </div>
            )}
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-end gap-2">
              <FormCombobox
                form={form}
                name="brandId"
                label={t('inventory.product.brand')}
                id="product-brand"
                options={(brands ?? []).map((brand) => ({ id: brand.id, name: brand.name }))}
                placeholder={t('common.select')}
                className="flex-1"
              />
              {canCreateBrand && (
                <button
                  type="button"
                  onClick={() => setShowBrandForm(!showBrandForm)}
                  aria-label={t('inventory.product.newBrand')}
                  aria-expanded={showBrandForm}
                  className="rounded-lg bg-accent px-3 py-2 text-on-accent hover:bg-accent-hover"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            {showBrandForm && (
              <div className="mt-2 flex items-start gap-2">
                <div className="flex-1">
                  <FormInput
                    form={brandForm}
                    name="name"
                    ariaLabel={t('inventory.product.newBrand')}
                    placeholder={t('inventory.product.newBrand')}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void brandForm.handleSubmit()}
                  disabled={createBrand.isPending}
                  className="rounded-lg bg-accent px-3 py-2 text-sm text-on-accent disabled:opacity-50"
                >
                  {t('common.save')}
                </button>
              </div>
            )}
          </div>
          <FormInput
            form={form}
            name="description"
            label={t('inventory.product.description')}
            id="product-description"
            className="sm:col-span-2"
          />
        </div>
      </fieldset>
      <fieldset disabled={submitting} className="space-y-4">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {t('inventory.product.groupPricing')}
        </legend>
        <p className="text-xs text-text-secondary">
          {currency ?? '—'} · {t('inventory.product.salePrice')}/{values.baseUnit} ·{' '}
          {t('inventory.product.purchaseCost')}/{values.baseUnit} · 1{' '}
          {values.purchaseUnit || values.baseUnit} = {values.conversionFactor} {values.baseUnit}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            form={form}
            name="costPrice"
            label={t('inventory.product.purchaseCost')}
            id="product-cost"
            type="number"
            min={0}
            step={0.01}
            required
          />
          <FormInput
            form={form}
            name="unitPrice"
            label={t('inventory.product.salePrice')}
            id="product-price"
            type="number"
            min={0}
            step={0.01}
            required
          />
          <FormSelect
            form={form}
            name="taxId"
            label={t('inventory.tax')}
            id="product-tax"
            placeholder={t('common.select')}
            options={vatTaxes.map((tax) => ({
              value: tax.id,
              label: `${tax.name} (${tax.rate}%)`,
            }))}
          />
          <FormSelect
            form={form}
            name="inventoryBehavior"
            label={t('inventory.product.inventoryBehavior')}
            id="product-inventory-behavior"
            options={(['RESALE', 'INPUT', 'ELABORATED', 'SERVICE'] as const).map((behavior) => ({
              value: behavior,
              label: t(`inventory.product.behavior.${behavior}`),
            }))}
          />
          {values.inventoryBehavior !== 'SERVICE' && (
            <FormSelect
              form={form}
              name="inputBehavior"
              label={t('inventory.product.inputBehavior')}
              id="product-input-behavior"
              options={(values.inventoryBehavior === 'INPUT'
                ? ['SOLO_CONSUMO', 'AMBOS']
                : ['SOLO_VENTA', 'AMBOS']
              ).map((behavior) => ({
                value: behavior,
                label: t(`inventory.product.behavior.${behavior}`),
              }))}
            />
          )}
          <FormCheckbox
            form={form}
            name="blockOnNoStock"
            label={t('inventory.product.blockOnNoStock')}
          />
        </div>
      </fieldset>
      <fieldset disabled={submitting} className="space-y-4">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {t('inventory.product.groupUnits')}
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormSelect
            form={form}
            name="baseUnit"
            label={t('inventory.product.baseUnit')}
            id="product-base-unit"
            options={['unidad', 'metro', 'gramo', 'litro', 'caja'].map((unit) => ({
              value: unit,
              label: t(`inventory.units.${unit}`),
            }))}
          />
          {values.inventoryBehavior !== 'SERVICE' && (
            <>
              <FormInput
                form={form}
                name="purchaseUnit"
                label={t('inventory.product.purchaseUnit')}
                id="product-purchase-unit"
                placeholder={t('inventory.product.purchaseUnitPlaceholder')}
              />
              <FormInput
                form={form}
                name="conversionFactor"
                label={t('inventory.product.conversionFactor')}
                id="product-conversion"
                type="number"
                min={0.000001}
                step={0.01}
              />
              <FormInput
                form={form}
                name="reorderPoint"
                label={t('inventory.product.reorderPoint')}
                id="product-reorder"
                type="number"
                min={0}
                step={0.01}
              />
              <FormInput
                form={form}
                name="minStock"
                label={t('inventory.product.minStock')}
                id="product-min-stock"
                type="number"
                min={0}
                step={0.01}
              />
              <FormInput
                form={form}
                name="maxStock"
                label={t('inventory.product.maxStock')}
                id="product-max-stock"
                type="number"
                min={0}
                step={0.01}
              />
            </>
          )}
        </div>
      </fieldset>
    </form>
  );

  const productActions = (
    <div className="flex justify-end gap-3">
      <button
        onClick={() => setShowForm(false)}
        className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
      >
        {t('common.cancel')}
      </button>
      <button
        onClick={handleCreate}
        disabled={submitting}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
      >
        {t('common.save')}
      </button>
    </div>
  );

  return (
    <>
      <ListPage
        title={t('inventory.products')}
        subtitle={t('inventory.productsSubtitle')}
        contentClassName="m-6 gap-4 overflow-y-auto"
        contentPadding={false}
        onRefresh={() =>
          Promise.all([
            refetchInventory(),
            client.invalidateQueries({ queryKey: ['inventory', 'summary'] }),
          ])
        }
        refreshing={refreshing}
        pagination={
          <ListPagination
            page={page}
            pageSize={pageSize}
            total={total}
            totalPages={Math.max(1, Math.ceil(total / pageSize))}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        }
      >
        <div className="shrink-0">
          <InventorySummaryCards />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            className="min-w-[12rem] flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-primary placeholder:text-text-secondary focus:border-accent focus:outline-none"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t('inventory.filter.category')}
            className="min-w-[9rem] rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">{t('inventory.filter.allCategories')}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label={t('inventory.filter.brand')}
            className="min-w-[9rem] rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">{t('inventory.filter.allBrands')}</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            aria-label={t('inventory.filter.status')}
            className="min-w-[9rem] rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="all">{t('inventory.filter.allStatuses')}</option>
            <option value="active">{t('inventory.filter.active')}</option>
            <option value="inactive">{t('inventory.filter.inactive')}</option>
          </select>
          {(categoryFilter || brandFilter || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('');
                setBrandFilter('');
                setStatusFilter('all');
              }}
              className="text-xs font-semibold text-accent hover:underline"
            >
              {t('inventory.filter.clear')}
            </button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <span className="text-xs text-text-secondary">
              {t('inventory.productsCount').replace('{count}', String(total))}
            </span>
            {selectedProductIds.size > 0 && (
              <>
                <span className="text-xs font-semibold text-accent">
                  {t('inventory.product.selectedCount').replace(
                    '{count}',
                    String(selectedProductIds.size),
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedProductIds(new Set())}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  {t('inventory.product.clearSelection')}
                </button>
              </>
            )}
            <button
              onClick={() => setGroupByCategory(!groupByCategory)}
              aria-pressed={groupByCategory}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                groupByCategory
                  ? 'bg-accent-alpha text-accent'
                  : 'border border-border text-text-secondary hover:text-text-primary'
              }`}
            >
              {t('inventory.groupByCategory')}
            </button>
            {canCreate && (
              <button
                onClick={() => setShowForm(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
              >
                <Plus size={14} aria-hidden="true" />
                {t('inventory.product.create')}
              </button>
            )}
          </div>
        </div>
        {listError && (
          <ReadErrorAlert
            error={listReadError}
            onRetry={() => void refetchInventory()}
            retrying={refreshing}
          />
        )}
        <div className="flex shrink-0 flex-col">
          {groupByCategory &&
            (() => {
              const categories = new Map<string, InventoryProduct[]>();
              for (const p of products) {
                const cat = p.category || t('inventory.summary.uncategorized');
                if (!categories.has(cat)) categories.set(cat, []);
                categories.get(cat)!.push(p);
              }
              return (
                <div className="space-y-1">
                  {Array.from(categories.entries()).map(([cat, items]) => (
                    <CategorySection key={cat} name={cat} count={items.length}>
                      <div className="px-2 pb-3 pt-1">
                        <VirtualGrid
                          data={items}
                          columns={columns}
                          selection={gridSelection}
                          loading={loading}
                          onRowClick={(row) => navigate(`/inventory/${row.id}`)}
                          emptyMessage=""
                          scrollable={false}
                        />
                      </div>
                    </CategorySection>
                  ))}
                </div>
              );
            })()}
          {!groupByCategory && (
            <VirtualGrid
              data={products}
              columns={columns}
              selection={gridSelection}
              loading={loading}
              sortColumn={sortColumn as keyof InventoryProduct | undefined}
              sortDirection={sortDirection}
              onSort={(col) => setSort(col as keyof InventoryProduct)}
              onRowClick={(row) => navigate(`/inventory/${row.id}`)}
              emptyMessage={filter ? t('common.noResults') : t('inventory.summary.emptyProducts')}
              scrollable={false}
            />
          )}
        </div>
      </ListPage>

      <Drawer.Root isOpen={showForm} onOpenChange={setShowForm}>
        <Drawer.Backdrop isDismissable>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[480px]">
              <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
                <Drawer.Heading className="font-brand text-base font-extrabold text-text-primary">
                  {t('inventory.product.create')}
                </Drawer.Heading>
                <Drawer.CloseTrigger
                  aria-label={t('common.close')}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <ProductImagePicker files={productImages} onChange={setProductImages} />
                <div className="mt-4">{productFields}</div>
                {error && (
                  <p role="alert" className="mt-4 text-sm text-error">
                    {error}
                  </p>
                )}
                {inlineError && (
                  <p role="alert" className="mt-4 text-sm text-error">
                    {inlineError}
                  </p>
                )}
              </Drawer.Body>
              <Drawer.Footer className="shrink-0 border-t border-border px-6 py-4">
                {productActions}
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer.Root>
    </>
  );
}

function ProductImageCell({
  productId,
  productName,
  rowImages,
}: {
  productId: string;
  productName: string;
  rowImages?: Array<ProductImage | string>;
}) {
  const { t } = useTranslation();
  const { data: fetchedImages } = useProductImages(productId);
  const images: ProductImage[] = (rowImages?.length ? rowImages : (fetchedImages ?? [])).map(
    (image, index) =>
      typeof image === 'string'
        ? { id: `row-image-${index}`, url: image, originalName: '' }
        : image,
  );
  const [index, setIndex] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopRotation = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => stopRotation, [stopRotation]);

  const startRotation = () => {
    if (images.length < 2 || intervalRef.current !== null) return;
    intervalRef.current = setInterval(() => {
      setIndex((current) => (current + 1) % images.length);
    }, 1000);
  };

  const handleMouseLeave = () => {
    stopRotation();
    setIndex(0);
  };

  const currentImage = images[index];
  return (
    <div
      className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-hover"
      onMouseEnter={startRotation}
      onMouseLeave={handleMouseLeave}
    >
      {currentImage ? (
        <img
          src={currentImage.url}
          alt={productName}
          title={productName}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <>
          <ImageIcon size={16} aria-hidden="true" className="text-text-secondary" />
          <span className="sr-only" data-testid="product-image-placeholder">
            {t('inventory.product.noImage')}
          </span>
        </>
      )}
    </div>
  );
}

function CategorySection({
  name,
  count,
  children,
}: {
  name: string;
  count: number;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-surface-hover px-3 py-2 text-left text-sm font-medium text-text-primary hover:bg-border"
      >
        <ChevronRight
          size={14}
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
        />
        {name}
        <span className="ml-auto text-xs text-text-secondary">
          {t('inventory.productsCount').replace('{count}', String(count))}
        </span>
      </button>
      {open && children}
    </div>
  );
}
