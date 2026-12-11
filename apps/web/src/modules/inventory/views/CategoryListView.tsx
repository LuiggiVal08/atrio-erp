import { useForm } from '@tanstack/react-form';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { usePermission } from '@/core/auth/usePermission';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { Modal } from '@/core/components/Modal';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import {
  applyServerErrors,
  resolveServerErrorMessage,
  clearServerErrors,
  FormInput,
  FormSelect,
} from '@/shared/form';
import { useCategories, type Category } from '@/shared/hooks/useCategories';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { categoryFormSchema, type CategoryFormValues } from '@/shared/validation/category';

import { useCreateCategory } from '../hooks/useCreateCategory';
import { useDeleteCategory } from '../hooks/useDeleteCategory';
import { useUpdateCategory } from '../hooks/useUpdateCategory';

type CategoryRow = Category;

export function CategoryListView() {
  const { t } = useTranslation();
  const canCreate = usePermission('inventory:category:create');
  const canUpdate = usePermission('inventory:category:update');
  const canDelete = usePermission('inventory:category:delete');
  const { data: categories = [], isLoading, refetch, isFetching } = useCategories();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CategoryRow | null>(null);

  const form = useForm({
    defaultValues: { name: '', parentId: '' } satisfies CategoryFormValues,
    validators: { onSubmit: categoryFormSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        await createCategory.mutateAsync({
          name: value.name.trim(),
          parentId: value.parentId || undefined,
        });
        form.reset();
        setShowForm(false);
      } catch (err) {
        const result = applyServerErrors(form, err);
        setError(resolveServerErrorMessage(result, t('inventory.categoryView.createError')));
      }
    },
  });

  const editForm = useForm({
    defaultValues: { name: '', parentId: '' } satisfies CategoryFormValues,
    validators: { onSubmit: categoryFormSchema },
    onSubmit: ({ value }) => {
      if (!editing || !canUpdate || !value.name.trim()) return;
      setError(null);
      updateCategory.mutate(
        {
          id: editing.id,
          name: value.name.trim(),
          parentId: value.parentId || null,
        },
        {
          onSuccess: () => {
            clearServerErrors(editForm);
            editForm.reset();
            setEditing(null);
            setError(null);
          },
          onError: (err: any) => {
            const result = applyServerErrors(editForm, err);
            setError(resolveServerErrorMessage(result, t('inventory.categoryView.updateError')));
          },
        },
      );
    },
  });

  const categoryMap = new Map<string, CategoryRow>(
    categories.map((c): [string, CategoryRow] => [c.id, c]),
  );

  const getPath = (category: CategoryRow) => {
    const parts: string[] = [category.name];
    let current = category.parentId ? categoryMap.get(category.parentId) : undefined;
    let guard = 0;
    while (current && guard < 6) {
      parts.unshift(current.name);
      current = current.parentId ? categoryMap.get(current.parentId) : undefined;
      guard += 1;
    }
    return parts.join(' / ');
  };

  const toggleForm = () => {
    if (!canCreate) return;
    if (showForm) {
      form.reset();
      setShowForm(false);
    } else {
      clearServerErrors(form);
      setError(null);
      setShowForm(true);
    }
  };

  useEffect(() => {
    if (!editing) return;
    clearServerErrors(editForm);
    editForm.reset(
      { name: editing.name, parentId: editing.parentId ?? '' },
      { keepDefaultValues: true },
    );
  }, [editForm, editing]);

  const handleStartEdit = (row: CategoryRow) => {
    if (!canUpdate) return;
    setEditing(row);
    setError(null);
  };

  const cancelEdit = () => {
    clearServerErrors(editForm);
    editForm.reset();
    setEditing(null);
    setError(null);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    deleteCategory.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        setError(null);
      },
      onError: (err: any) => {
        const message =
          err?.response?.data?.message || err?.message || t('inventory.categoryView.deleteError');
        setError(Array.isArray(message) ? message.join(' ') : message);
        setDeleteTarget(null);
      },
    });
  };

  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return categories;
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...categories].sort(
      (a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]),
    );
  }, [categories, sortColumn, sortDirection]);
  const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const parentOptions = categories.filter((c) => c.id !== editing?.id);

  const allColumns: GridColumn<CategoryRow>[] = [
    {
      key: 'name',
      label: t('inventory.categoryView.name'),
      render: (_value, row) => {
        if (editing?.id === row.id) {
          return (
            <FormInput
              form={editForm}
              name="name"
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void editForm.handleSubmit();
                } else if (event.key === 'Escape') {
                  cancelEdit();
                }
              }}
              ariaLabel={t('inventory.categoryView.name')}
              required
            />
          );
        }
        return (
          <Link
            to={`/inventory/categories/${row.id}`}
            className="flex min-w-0 items-center gap-3 group"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-canvas text-xs font-semibold text-text-secondary">
              {row.imageUrl ? (
                <img src={row.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                row.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-medium text-text-primary group-hover:text-accent">
                {row.name}
              </span>
              <span className="block truncate text-[11px] text-text-secondary">{getPath(row)}</span>
            </div>
          </Link>
        );
      },
    },
    {
      key: 'parentId',
      label: t('inventory.categoryView.parent'),
      render: (_value, row) => {
        if (editing?.id === row.id) {
          return (
            <FormSelect
              form={editForm}
              name="parentId"
              ariaLabel={t('inventory.categoryView.parent')}
              placeholder={t('inventory.categoryView.noParent')}
              options={parentOptions.map((parent) => ({
                value: parent.id,
                label: parent.name,
              }))}
            />
          );
        }
        return (
          <span className="text-text-secondary">
            {row.parentId ? (categoryMap.get(row.parentId)?.name ?? '—') : '—'}
          </span>
        );
      },
    },
    {
      key: 'productCount',
      label: t('inventory.categoryView.products'),
      width: 120,
      align: 'right',
      render: (_value, row) => (
        <span className="inline-flex rounded-full bg-surface-hover px-2 py-0.5 text-[11px] font-medium tabular-nums text-text-secondary">
          {row.productCount ?? 0}
        </span>
      ),
    },
    {
      key: 'actions',
      label: '',
      width: 110,
      align: 'right',
      render: (_value, row) => {
        if (editing?.id === row.id) {
          return (
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => void editForm.handleSubmit()}
                disabled={updateCategory.isPending}
                aria-label={t('common.save')}
                className="rounded p-1 text-success hover:bg-success/10"
              >
                <Check size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={cancelEdit}
                aria-label={t('common.cancel')}
                className="rounded p-1 text-text-secondary hover:bg-canvas"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        }
        return (
          <div className="flex items-center justify-end gap-1">
            {canUpdate && (
              <button
                onClick={() => handleStartEdit(row)}
                aria-label={t('common.edit')}
                className="rounded p-1 text-text-secondary hover:bg-canvas"
              >
                <Pencil size={16} aria-hidden="true" />
              </button>
            )}
            {canDelete && (
              <button
                onClick={() => setDeleteTarget(row)}
                disabled={deleteCategory.isPending}
                aria-label={t('common.delete')}
                className="rounded p-1 text-text-secondary hover:bg-error/10 hover:text-error disabled:opacity-50"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const columns =
    canUpdate || canDelete ? allColumns : allColumns.filter((column) => column.key !== 'actions');

  return (
    <ListPage
      title={t('inventory.categories')}
      subtitle={t('inventory.categoryView.subtitle')}
      onRefresh={refetch}
      refreshing={isFetching}
      pagination={
        <ListPagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={pagination.total}
          totalPages={pagination.totalPages}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      }
      actions={
        canCreate ? (
          <button
            onClick={toggleForm}
            aria-expanded={showForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
          >
            <Plus size={14} aria-hidden="true" />
            {t('inventory.categoryView.create')}
          </button>
        ) : null
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 flex shrink-0 items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-4 py-2 text-sm text-error"
        >
          <span className="flex-1">{error}</span>
          <button
            onClick={() => setError(null)}
            aria-label={t('common.close')}
            className="text-error hover:opacity-80"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {showForm && canCreate && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="mb-4 grid shrink-0 grid-cols-1 items-end gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <FormInput
            form={form}
            name="name"
            label={t('inventory.categoryView.name')}
            placeholder={t('inventory.categoryView.namePlaceholder')}
            required
          />
          <FormSelect
            form={form}
            name="parentId"
            label={t('inventory.categoryView.parent')}
            placeholder={t('inventory.categoryView.noParent')}
            options={categories.map((cat) => ({ value: cat.id, label: cat.name }))}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                form.reset();
                setShowForm(false);
              }}
              className="rounded-lg px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={createCategory.isPending}
              className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
            >
              {t('common.save')}
            </button>
          </div>
        </form>
      )}

      <VirtualGrid
        data={pagination.pageItems}
        onSort={(col, dir) => {
          setSortColumn(String(col));
          setSortDirection(dir);
        }}
        sortColumn={sortColumn ?? undefined}
        sortDirection={sortDirection}
        columns={columns}
        loading={isLoading}
        emptyMessage={t('inventory.categoryView.empty')}
        emptyActionLabel={canCreate ? t('inventory.categoryView.create') : undefined}
        emptyAction={canCreate ? () => setShowForm(true) : undefined}
      />

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t('inventory.categoryView.deleteTitle')}
        size="sm"
      >
        <p className="text-sm text-text-secondary">
          {t('inventory.categoryView.deleteConfirm').replace('{name}', deleteTarget?.name ?? '')}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-lg px-3 py-2 text-xs text-text-secondary hover:text-text-primary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={deleteCategory.isPending}
            className="rounded-lg bg-error px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {t('common.delete')}
          </button>
        </div>
      </Modal>
    </ListPage>
  );
}
