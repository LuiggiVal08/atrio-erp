import { useEffect, useState } from 'react';
import { Modal } from '@/core/components/Modal';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney, formatRate } from '@/shared/lib/format';
import { getCurrencyLabel } from '@/shared/lib/currency';
import {
  useBaseCurrencyChangePreview,
  useChangeBaseCurrency,
} from '@/modules/localization/hooks/useCurrencyConfig';

interface BaseCurrencyChangeDialogProps {
  open: boolean;
  target: string | null;
  currentBase: string;
  pivotCurrency?: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { message?: unknown } }; message?: unknown })
    ?.response?.data?.message ?? (error as { message?: unknown })?.message;
  return typeof message === 'string' && message.length > 0 ? message : fallback;
}

export function BaseCurrencyChangeDialog({
  open,
  target,
  currentBase,
  pivotCurrency,
  onClose,
  onChanged,
}: BaseCurrencyChangeDialogProps) {
  const { t, locale } = useTranslation();
  const [confirmation, setConfirmation] = useState('');

  useEffect(() => {
    setConfirmation('');
  }, [open, target]);

  const effectivePivot = pivotCurrency && pivotCurrency !== target ? pivotCurrency : null;
  const preview = useBaseCurrencyChangePreview(
    open && target ? { target, ...(effectivePivot ? { pivotCurrency: effectivePivot } : {}) } : null,
  );
  const change = useChangeBaseCurrency();

  const data = preview.data;
  const rate = data?.rate ?? 0;
  const confirmLabel = t('settings.currencies.baseChangeConfirmLabel').replace('{code}', target ?? '');
  const canConfirm = Boolean(data) && confirmation === target && !change.isPending;
  const error = preview.isError
    ? errorMessage(preview.error, t('settings.currencies.baseChangeError'))
    : change.isError
      ? errorMessage(change.error, t('settings.currencies.baseChangeError'))
      : null;

  const handleConfirm = async () => {
    if (!target || !data || !canConfirm) return;
    try {
      await change.mutateAsync({
        target,
        expectedBase: data.fromCurrency || currentBase,
        confirm: true,
        ...(data.pivotCurrency ? { pivotCurrency: data.pivotCurrency } : {}),
      });
      onChanged?.();
      onClose();
    } catch {
      setConfirmation('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('settings.currencies.baseChangeTitle')}
      size="lg"
    >
      <div className="space-y-4">
        <p className="text-sm font-semibold text-text-primary">
          {currentBase} → {target}
        </p>
        <p className="text-xs text-text-secondary">
          {t('settings.currencies.baseChangeSubtitle')}
        </p>

        {preview.isPending && (
          <p className="text-sm text-text-secondary">{t('common.loading')}</p>
        )}

        {error && (
          <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-canvas px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-text-muted">
                  {t('settings.currencies.baseChangeRate')}
                </p>
                <p className="text-sm font-semibold text-text-primary">
                  {formatRate(rate, 6, locale)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-canvas px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-text-muted">
                  {t('settings.currencies.baseChangeAffected')}
                </p>
                <p className="text-sm font-semibold text-text-primary">
                  {data.affectedCounts.products + data.affectedCounts.productCostHistory +
                    data.affectedCounts.productSupplier}
                </p>
              </div>
            </div>

            {data.pivotCurrency && (
              <p className="text-xs text-text-secondary">
                {t('settings.currencies.baseChangePivot')}:{' '}
                {getCurrencyLabel(data.pivotCurrency, locale)}
              </p>
            )}

            <p className="text-xs text-text-secondary">
              {t('settings.currencies.baseChangeSample')}:{' '}
              {formatMoney(10, data.fromCurrency)} → {formatMoney(10 * rate, data.toCurrency)}
            </p>
            <p className="text-xs text-text-secondary">
              {t('settings.currencies.baseChangeWarning')}
            </p>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-text-secondary">
                {confirmLabel}
              </span>
              <input
                aria-label={confirmLabel}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => void handleConfirm()}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
              >
                {t('settings.currencies.baseChangeConfirm')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
