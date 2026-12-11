import { useForm } from '@tanstack/react-form';
import { ArrowLeft, Boxes, FolderTree, ImagePlus, Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { usePermission } from '@/core/auth/usePermission';
import { ListPagination } from '@/core/components/ListPagination';
import { Skeleton } from '@/core/components/Skeleton';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import {
  applyServerErrors,
  clearServerErrors,
  extractServerMessage,
  FormInput,
  FormSelect,
  resolveServerErrorMessage,
} from '@/shared/form';
import { useCategory } from '@/shared/hooks/useCategories';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { categoryFormSchema, type CategoryFormValues } from '@/shared/validation/category';

import { useInventoryList } from '../hooks/useInventoryList';
import { useUpdateCategory, useUploadCategoryImage } from '../hooks/useUpdateCategory';
import { useInventoryStore } from '../store/inventory-store';

export function CategoryDetailView() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const canUpdate = usePermission('inventory:category:update');
  const { data: category, isLoading, isError, error, refetch, isFetching } = useCategory(id);
  const updateCategory = useUpdateCategory();
  const uploadImage = useUploadCategoryImage();
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { filter, setFilter, page, pageSize, setPage, setPageSize } = useInventoryStore();
  const { items, total } = useInventoryList({ categoryId: id });

  useEffect(() => {
    setFilter('');
    setPage(1);
  }, [id, setFilter, setPage]);

  const form = useForm({
    defaultValues: { name: '', parentId: '' } satisfies CategoryFormValues,
    validators: { onSubmit: categoryFormSchema },
    onSubmit: async ({ value }) => {
      if (!category || !canUpdate) return;
      setSaveError(null);
      try {
        await updateCategory.mutateAsync({
          id: category.id,
          name: value.name.trim(),
          parentId: value.parentId || null,
        });
        setEditing(false);
      } catch (err) {
        setSaveError(
          resolveServerErrorMessage(
            applyServerErrors(form, err),
            t('inventory.categoryView.updateError'),
          ),
        );
      }
    },
  });

  useEffect(() => {
    if (!category) return;
    clearServerErrors(form);
    form.reset(
      { name: category.name, parentId: category.parentId ?? '' },
      { keepDefaultValues: true },
    );
  }, [category, form]);

  const productColumns = useMemo<GridColumn<any>[]>(
    () => [
      { key: 'sku', label: t('inventory.product.sku'), width: 120 },
      { key: 'name', label: t('inventory.product.name') },
      { key: 'stock', label: t('inventory.stock'), width: 100, align: 'right' },
      {
        key: 'isActive',
        label: t('inventory.product.isActive'),
        width: 100,
        render: (_v, row) =>
          row.isActive
            ? t('inventory.product.statusActive')
            : t('inventory.product.statusInactive'),
      },
    ],
    [t],
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (isLoading) {
    return (
      <div className="grid gap-4 p-6">
        <Skeleton variant="rect" height={56} />
        <Skeleton variant="rect" height={220} />
        <Skeleton variant="rect" height={280} />
      </div>
    );
  }

  if (isError || !category) {
    const notFound = (error as { response?: { status?: number } })?.response?.status === 404;
    return (
      <div className="grid place-items-center gap-3 p-10 text-center">
        <p role={isError ? 'alert' : undefined} className="text-sm text-text-secondary">
          {notFound ? t('inventory.categoryView.notFound') : t('inventory.product.loadError')}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="text-xs font-semibold text-accent disabled:opacity-50"
        >
          {isFetching ? t('common.loading') : t('common.retry')}
        </button>
        <Link
          to="/inventory/categories"
          className="text-xs font-semibold text-accent hover:underline"
        >
          {t('inventory.categoryView.backToCategories')}
        </Link>
      </div>
    );
  }

  // children rendered as full list; products use paginated inventory list

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border px-6 pb-4 pt-4">
        <Link
          to="/inventory/categories"
          className="mb-2 inline-flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft size={13} aria-hidden="true" />
          {t('inventory.categoryView.backToCategories')}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => canUpdate && fileRef.current?.click()}
              disabled={!canUpdate || uploadImage.isPending}
              className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface text-text-secondary hover:border-accent disabled:cursor-default disabled:opacity-60"
              aria-label={t('inventory.categoryView.changeImage')}
            >
              {category.imageUrl ? (
                <img
                  src={category.imageUrl}
                  alt={category.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImagePlus size={20} aria-hidden="true" />
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file)
                  uploadImage.mutate(
                    { id: category.id, file },
                    {
                      onError: (err) =>
                        setSaveError(
                          extractServerMessage(err, t('inventory.categoryView.imageError')),
                        ),
                    },
                  );
              }}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold text-text-primary">{category.name}</h1>
                {category.parent && (
                  <span className="rounded bg-surface-hover px-2 py-0.5 text-[11px] text-text-secondary">
                    {category.parent.name}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-text-secondary">
                {t('inventory.categoryView.detailSubtitle')}
              </p>
            </div>
          </div>
          {canUpdate && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
            >
              <Pencil size={13} aria-hidden="true" />
              {t('common.edit')}
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {saveError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-error/30 bg-error/10 px-4 py-2 text-sm text-error"
          >
            {saveError}
          </div>
        )}

        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs text-text-secondary">
              {t('inventory.categoryView.directProducts')}
            </p>
            <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-text-primary">
              <Boxes size={18} className="text-accent" aria-hidden="true" />
              {category.productCount}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs text-text-secondary">
              {t('inventory.categoryView.subcategories')}
            </p>
            <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-text-primary">
              <FolderTree size={18} className="text-accent" aria-hidden="true" />
              {category.children.length}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs text-text-secondary">{t('inventory.categoryView.parent')}</p>
            <p className="mt-1 truncate text-sm font-medium text-text-primary">
              {category.parent?.name ?? t('inventory.categoryView.noParent')}
            </p>
          </div>
        </div>

        <section className="mb-4 rounded-xl border border-border bg-surface">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-text-primary">
              {editing
                ? t('inventory.categoryView.editTitle')
                : t('inventory.categoryView.detailsTitle')}
            </h2>
          </div>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void form.handleSubmit();
              }}
            >
              <div className="grid gap-3 p-4 sm:grid-cols-2">
                <FormInput
                  form={form}
                  name="name"
                  label={t('inventory.categoryView.name')}
                  required
                />
                <FormSelect
                  form={form}
                  name="parentId"
                  label={t('inventory.categoryView.parent')}
                  placeholder={t('inventory.categoryView.noParent')}
                  options={[]}
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    form.reset({ name: category.name, parentId: category.parentId ?? '' });
                  }}
                  className="rounded-lg px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={updateCategory.isPending}
                  className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent disabled:opacity-50"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-4 p-4 sm:grid-cols-3">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t('inventory.categoryView.name')}
                </dt>
                <dd className="mt-1 text-sm text-text-primary">{category.name}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t('inventory.categoryView.parent')}
                </dt>
                <dd className="mt-1 text-sm text-text-primary">{category.parent?.name ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t('inventory.categoryView.directProducts')}
                </dt>
                <dd className="mt-1 text-sm text-text-primary">{category.productCount}</dd>
              </div>
            </dl>
          )}
        </section>

        <section className="mb-4 rounded-xl border border-border bg-surface">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-text-primary">
              {t('inventory.categoryView.subcategories')}
            </h2>
          </div>
          <div className="p-4">
            {category.children.length === 0 ? (
              <p className="text-sm text-text-secondary">
                {t('inventory.categoryView.noSubcategories')}
              </p>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {category.children.map((child) => (
                  <Link
                    key={child.id}
                    to={`/inventory/categories/${child.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-canvas text-xs text-text-secondary">
                        {child.imageUrl ? (
                          <img src={child.imageUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          child.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <span className="truncate text-sm font-medium text-text-primary">
                        {child.name}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-[11px] tabular-nums text-text-secondary">
                      {child.productCount} {t('inventory.nav.products').toLowerCase()}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold text-text-primary">
              {t('inventory.categoryView.productsTitle')}
            </h2>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t('common.search')}
              className="w-full max-w-xs rounded-lg border border-border bg-canvas min-h-10 px-5 py-2.5 text-sm text-text-primary"
            />
          </div>
          <div className="p-4">
            <VirtualGrid
              data={items}
              columns={productColumns}
              loading={false}
              emptyMessage={t('inventory.categoryView.noProducts')}
            />
          </div>
          <div className="border-t border-border px-4 py-2">
            <ListPagination
              page={page}
              pageSize={pageSize}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
