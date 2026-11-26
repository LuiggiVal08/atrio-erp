import { useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { Modal } from '@/core/components/Modal';
import { Skeleton } from '@/core/components/Skeleton';
import { toastService } from '@/core/services/toast-service';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { formatMoney } from '@/shared/lib/format';
import { FormCheckbox, FormInput, FormSelect, applyServerErrors } from '@/shared/form';
import {
  productSupplierDefaults,
  productSupplierFormSchema,
  productSupplierPayload,
  type ProductSupplierFormValues,
} from '@/shared/validation/product-supplier';
import {
  useCreateProductSupplierLink,
  useDeleteProductSupplierLink,
  useProductSupplierLinks,
  useSetPrimaryProductSupplierLink,
  useUpdateProductSupplierLink,
  type ProductSupplierLink,
} from '../hooks/useProductSupplierLinks';

interface ProductSuppliersSectionProps {
  productId: string;
  supplierOptions: Array<{ id: string; name: string }>;
  canEdit: boolean;
}

const cellClass = 'px-3 py-2 text-sm text-text-primary';
const headerClass = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-text-secondary';

type Editing = ProductSupplierLink | 'new' | null;

export function ProductSuppliersSection({ productId, supplierOptions, canEdit }: ProductSuppliersSectionProps) {
  const links = useProductSupplierLinks(productId);
  const currency = useReferenceCurrency();
  const createLink = useCreateProductSupplierLink();
  const updateLink = useUpdateProductSupplierLink();
  const setPrimary = useSetPrimaryProductSupplierLink();
  const deleteLink = useDeleteProductSupplierLink();
  const [editing, setEditing] = useState<Editing>(null);
  const [formError, setFormError] = useState('');

  const form = useForm({
    defaultValues: productSupplierDefaults,
    validators: { onSubmit: productSupplierFormSchema },
    onSubmit: async ({ value }) => {
      if (!editing) return;
      setFormError('');
      const payload = productSupplierPayload(value);
      try {
        if (editing === 'new') {
          await createLink.mutateAsync({ productId, ...payload });
          toastService.success('Proveedor agregado al producto');
        } else {
          await updateLink.mutateAsync({
            productId,
            supplierId: editing.supplierId,
            supplierSku: payload.supplierSku,
            unitCost: payload.unitCost,
            lastCost: payload.lastCost,
            leadTimeDays: payload.leadTimeDays,
            isPrimary: payload.isPrimary,
            isActive: payload.isActive,
          });
          toastService.success('Relación con proveedor actualizada');
        }
        form.reset(productSupplierDefaults);
        setEditing(null);
      } catch (error) {
        const { unmapped } = applyServerErrors(form, error);
        setFormError(unmapped.join(' ') || 'No se pudo guardar la relación con el proveedor.');
      }
    },
  });
  const submitting = useStore(form.store, (state) => state.isSubmitting);
  const busy = createLink.isPending || updateLink.isPending || setPrimary.isPending || deleteLink.isPending || submitting;

  const rows = links.data ?? [];
  const optionsForForm = (() => {
    const options = [...supplierOptions];
    if (editing !== 'new' && editing) {
      const currentId = editing.supplierId;
      if (!options.some((option) => option.id === currentId)) {
        options.push({ id: currentId, name: editing.supplierName ?? currentId });
      }
    }
    return options.map((option) => ({ value: option.id, label: option.name }));
  })();

  const openCreate = () => {
    form.reset(productSupplierDefaults);
    setFormError('');
    setEditing('new');
  };

  const openEdit = (link: ProductSupplierLink) => {
    const values: ProductSupplierFormValues = {
      supplierId: link.supplierId,
      supplierSku: link.supplierSku ?? '',
      unitCost: link.unitCost ?? undefined,
      lastCost: link.lastCost ?? undefined,
      leadTimeDays: link.leadTimeDays ?? undefined,
      isPrimary: link.isPrimary,
      isActive: link.isActive,
    };
    form.reset(values);
    setFormError('');
    setEditing(link);
  };

  const runAction = async (action: () => Promise<unknown>, successMessage: string) => {
    setFormError('');
    try {
      await action();
      toastService.success(successMessage);
    } catch (error) {
      setFormError('No se pudo completar la operación. Inténtalo de nuevo.');
    }
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-text-primary">Proveedores</h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Relaciones de abastecimiento, condiciones comerciales y proveedor principal.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
          >
            + Agregar proveedor
          </button>
        )}
      </div>

      {links.isLoading ? (
        <Skeleton variant="rect" height={80} />
      ) : links.isError ? (
        <div role="alert" className="text-sm text-error">
          No se pudo cargar la lista de proveedores.{' '}
          <button type="button" onClick={() => void links.refetch()} className="underline">
            Reintentar
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-text-secondary">
          Este producto aún no tiene proveedores asociados.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full border-collapse">
            <thead className="bg-surface-hover">
              <tr>
                <th className={headerClass}>Proveedor</th>
                <th className={headerClass}>Ref. proveedor</th>
                <th className={headerClass}>Costo</th>
                <th className={headerClass}>Último costo</th>
                <th className={headerClass}>Entrega</th>
                <th className={headerClass}>Principal</th>
                <th className={headerClass}>Activo</th>
                {canEdit && <th className={headerClass}>Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((link) => (
                <tr key={link.id}>
                  <td className={cellClass}>{link.supplierName ?? link.supplierId}</td>
                  <td className={cellClass}>{link.supplierSku ?? '—'}</td>
                  <td className={cellClass}>{link.unitCost != null ? formatMoney(Number(link.unitCost), currency) : '—'}</td>
                  <td className={cellClass}>{link.lastCost != null ? formatMoney(Number(link.lastCost), currency) : '—'}</td>
                  <td className={cellClass}>{link.leadTimeDays != null ? `${link.leadTimeDays} d` : '—'}</td>
                  <td className={cellClass}>
                    {link.isPrimary ? (
                      <span className="rounded-full bg-accent-alpha px-2 py-0.5 text-xs font-medium text-accent">Sí</span>
                    ) : (
                      'No'
                    )}
                  </td>
                  <td className={cellClass}>{link.isActive ? 'Sí' : 'No'}</td>
                  {canEdit && (
                    <td className={cellClass}>
                      <div className="flex flex-wrap gap-3 text-xs">
                        <button type="button" onClick={() => openEdit(link)} disabled={busy} className="text-accent hover:underline disabled:opacity-50">
                          Editar
                        </button>
                        {!link.isPrimary && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(
                              () => setPrimary.mutateAsync({ productId, supplierId: link.supplierId }),
                              'Proveedor principal actualizado',
                            )}
                            className="text-accent hover:underline disabled:opacity-50"
                          >
                            Hacer principal
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(
                            () => deleteLink.mutateAsync({ productId, supplierId: link.supplierId }),
                            'Proveedor eliminado del producto',
                          )}
                          className="text-error hover:underline disabled:opacity-50"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formError && <p role="alert" className="mt-3 text-sm text-error">{formError}</p>}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Agregar proveedor' : 'Editar proveedor'}
        size="md"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormSelect
              form={form}
              name="supplierId"
              label="Proveedor"
              required
              placeholder="Seleccionar..."
              options={optionsForForm}
            />
            <FormInput form={form} name="supplierSku" label="Referencia del proveedor" />
            <FormInput form={form} name="unitCost" label="Costo de compra" type="number" min={0} step="0.01" />
            <FormInput form={form} name="lastCost" label="Último costo" type="number" min={0} step="0.01" />
            <FormInput form={form} name="leadTimeDays" label="Días de entrega" type="number" min={0} step="1" />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <FormCheckbox form={form} name="isActive" label="Relación activa" />
            <FormCheckbox form={form} name="isPrimary" label="Proveedor principal" />
          </div>
          {formError && <p role="alert" className="text-sm text-error">{formError}</p>}
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
