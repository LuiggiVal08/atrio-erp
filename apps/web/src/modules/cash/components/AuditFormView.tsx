import { useTranslation } from '@/shared/hooks/useTranslation';
import {
  getCurrencyDigits,
  getCurrencyLabel,
  getCurrencyName,
  getCurrencySymbol,
} from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import { useCashAuditStore } from '@/modules/cash/store/cash-audit-store';
import { useCashCurrencyOptions } from '@/modules/cash/hooks/useCashCurrencyOptions';
import { Drawer } from '@/core/components/Drawer';
import { Banknote } from 'lucide-react';
import { useState } from 'react';

type DenominationCounts = Record<string, Record<string, number>>;

const cloneDenominations = (value: DenominationCounts | undefined): DenominationCounts =>
  Object.fromEntries(
    Object.entries(value ?? {}).map(([currency, counts]) => [currency, { ...counts }]),
  );

const normalizeQuantity = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

export function AuditFormView({ onApprove }: { onApprove?: () => void }) {
  const { t, locale } = useTranslation();
  const { audit, setCounted, approve, reject, setClosingNote, setClosingDenominations } =
    useCashAuditStore();
  const { baseCurrency, currencies, denominationOptions } = useCashCurrencyOptions();
  const [showDenominations, setShowDenominations] = useState(false);
  const [draftDenominations, setDraftDenominations] = useState<DenominationCounts>({});

  if (!audit) return null;

  const handleCountedChange = (field: string, value: string) => {
    const num = parseFloat(value) || 0;
    setCounted({
      cash: field === 'cash' ? num : (audit.countedCash ?? 0),
      card: field === 'card' ? num : (audit.countedCard ?? 0),
      transfer: field === 'transfer' ? num : (audit.countedTransfer ?? 0),
    });
  };

  const handleOpenDenominations = () => {
    setDraftDenominations(cloneDenominations(audit.closingDenominations));
    setShowDenominations(true);
  };

  const handleDraftDenomination = (currency: string, denomination: number, value: string) => {
    const key = String(denomination);
    const quantity = normalizeQuantity(value);
    setDraftDenominations((current) => ({
      ...current,
      [currency]: {
        ...(current[currency] ?? {}),
        [key]: quantity,
      },
    }));
  };

  const handleAdjustDenomination = (currency: string, denomination: number, delta: number) => {
    const key = String(denomination);
    setDraftDenominations((current) => ({
      ...current,
      [currency]: {
        ...(current[currency] ?? {}),
        [key]: Math.max(0, (current[currency]?.[key] ?? 0) + delta),
      },
    }));
  };

  const handleConfirmDenominations = () => {
    setClosingDenominations(cloneDenominations(draftDenominations));
    setShowDenominations(false);
  };

  const handleCancelDenominations = () => {
    setDraftDenominations(cloneDenominations(audit.closingDenominations));
    setShowDenominations(false);
  };

  const physicalCash = Object.entries(audit.closingDenominations?.[baseCurrency] || {}).reduce(
    (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
    0,
  );
  const cashDifference =
    physicalCash - (audit.expectedCashByCurrency[baseCurrency] ?? audit.expectedCash);
  const hasCashDifference = currencies.some((currency) => {
    const counted = audit.countedCashByCurrency[currency] ?? 0;
    const expected = audit.expectedCashByCurrency[currency] ?? 0;
    return counted !== expected;
  });
  const needsNote = hasCashDifference && !audit.closingNote.trim();

  const currencyRows = currencies
    .filter(
      (currency) =>
        Object.prototype.hasOwnProperty.call(audit.expectedCashByCurrency, currency) ||
        Object.prototype.hasOwnProperty.call(audit.countedCashByCurrency, currency),
    )
    .map((currency) => ({
      key: `cash:${currency}`,
      label: `Efectivo ${getCurrencyLabel(currency, locale || 'es')}`,
    }));
  const renderDenomination = (currency: string, denomination: number) => {
    const key = String(denomination);
    const quantity = draftDenominations[currency]?.[key] ?? 0;
    const denominationLabel = denomination.toLocaleString(locale || 'es');
    const formattedDenomination = formatMoney(denomination, currency);
    const currencyName = getCurrencyName(currency, locale || 'es');
    const subtotal = denomination * quantity;
    const quantityLabel = `${t('cash.session.breakdownQuantity')} ${denominationLabel}`;

    return (
      <tr key={denomination} className="border-b border-border/60 last:border-b-0">
        <td className="py-3 pr-3 align-middle">
          <div className="flex min-w-0 items-center gap-2 font-medium text-text-primary">
            <Banknote size={16} className="shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 truncate">
              {formattedDenomination} {currencyName}
            </span>
          </div>
        </td>
        <td className="px-3 py-3 align-middle">
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-surface">
            <button
              type="button"
              onClick={() => handleAdjustDenomination(currency, denomination, -1)}
              disabled={quantity === 0}
              className="px-2.5 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
              aria-label={`${t('cash.session.reduceQuantity')} ${denominationLabel}`}
            >
              −
            </button>
            <input
              type="number"
              min="0"
              step="1"
              value={quantity}
              onChange={(event) =>
                handleDraftDenomination(currency, denomination, event.target.value)
              }
              className="w-14 border-x border-border bg-canvas px-1 py-1.5 text-center text-sm tabular-nums text-text-primary"
              aria-label={quantityLabel}
            />
            <button
              type="button"
              onClick={() => handleAdjustDenomination(currency, denomination, 1)}
              className="px-2.5 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
              aria-label={`${t('cash.session.increaseQuantity')} ${denominationLabel}`}
            >
              +
            </button>
          </div>
        </td>
        <td className="py-3 pl-3 text-right align-middle text-sm tabular-nums text-text-primary">
          {formatMoney(subtotal, currency)}
        </td>
      </tr>
    );
  };

  const renderCurrency = (currency: string) => {
    const configuredDenominations = denominationOptions[currency] ?? [];
    const recordedDenominations = Object.keys(draftDenominations[currency] ?? {})
      .map(Number)
      .filter((denomination) => Number.isFinite(denomination) && denomination > 0);
    const values = new Set([...configuredDenominations, ...recordedDenominations]);
    const listedDenominations = [...values].sort((a, b) => b - a);
    const currencySupportsCents = getCurrencyDigits(currency) > 0;
    const wholeDenominations = currencySupportsCents
      ? listedDenominations.filter((denomination) => denomination >= 1)
      : listedDenominations;
    const fractionalDenominations = currencySupportsCents
      ? listedDenominations.filter((denomination) => denomination < 1)
      : [];
    const symbol = getCurrencySymbol(currency);
    const currencyName = getCurrencyName(currency, locale || 'es');
    const currencyTotal = Object.entries(draftDenominations[currency] ?? {}).reduce(
      (sum, [denomination, quantity]) => sum + Number(denomination) * quantity,
      0,
    );
    const formattedTotal = formatMoney(currencyTotal, currency);

    const coinsAndFractionsSeparator = currencySupportsCents ? (
      <tr key="coins-and-fractions" className="border-0">
        <td colSpan={3} className="py-0">
          <div
            className="my-4 flex items-center gap-3"
            role="separator"
            aria-label={t('cash.session.coinsAndFractions')}
          >
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            <span className="text-[11px] font-medium text-text-secondary">
              {t('cash.session.coinsAndFractions')}
            </span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>
        </td>
      </tr>
    ) : null;

    return (
      <section key={currency} className="rounded-lg border border-border p-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-text-primary">
            <span className="truncate">
              {symbol} {currencyName}
            </span>
            <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-[10px] text-text-secondary">
              {currency}
            </span>
          </span>
          <span className="shrink-0 text-xs tabular-nums text-text-secondary">
            {formattedTotal}
          </span>
        </div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-text-secondary">
              <th className="pb-2 pr-3 font-medium">{t('cash.session.denomination')}</th>
              <th className="px-3 pb-2 font-medium">{t('cash.session.quantityBills')}</th>
              <th className="pb-2 pl-3 text-right font-medium">{t('cash.session.subtotal')}</th>
            </tr>
          </thead>
          <tbody>
            {wholeDenominations.map((denomination) => renderDenomination(currency, denomination))}
            {coinsAndFractionsSeparator}
            {fractionalDenominations.map((denomination) =>
              renderDenomination(currency, denomination),
            )}
          </tbody>
        </table>
      </section>
    );
  };

  const fields = [
    ...currencyRows,
    { key: 'card', label: t('cash.audit.card') },
    { key: 'transfer', label: t('cash.audit.transfer') },
  ];

  return (
    <div className="rounded-xl border border-border bg-surface p-6">
      <h3 className="mb-4 text-sm font-semibold text-text-primary">{t('cash.audit.title')}</h3>

      <div className="mb-5 flex items-center justify-between rounded-lg border border-border px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-text-primary">Conteo físico por billetes</p>
          <p className="mt-0.5 text-xs text-text-secondary">
            Registra cuántas piezas hay por denominación
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenDenominations}
          className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text-primary hover:border-accent hover:text-accent"
        >
          Contar billetes
        </button>
      </div>

      <Drawer
        open={showDenominations}
        onClose={handleCancelDenominations}
        title={t('cash.session.breakdownDenominations')}
        icon={<Banknote size={18} aria-hidden="true" />}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleCancelDenominations}
              className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirmDenominations}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            >
              {t('cash.session.confirmApply')}
            </button>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          <p className="text-sm font-medium text-text-primary">
            {t('cash.session.breakdownPhysicalBills')}
          </p>
          {currencies.map(renderCurrency)}
        </div>
      </Drawer>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wider text-text-secondary">
              <th className="px-3 py-2 text-left font-medium">{t('cash.audit.cash')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('cash.audit.expected')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('cash.audit.counted')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('cash.audit.difference')}</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const cashCurrency = f.key.startsWith('cash:') ? f.key.slice(5) : null;
              const expected = cashCurrency
                ? (audit.expectedCashByCurrency[cashCurrency] ?? 0)
                : f.key === 'card'
                  ? audit.expectedCard
                  : audit.expectedTransfer;
              const counted = cashCurrency
                ? (audit.countedCashByCurrency[cashCurrency] ?? 0)
                : f.key === 'card'
                  ? (audit.countedCard ?? 0)
                  : (audit.countedTransfer ?? 0);
              const diff = counted - expected;
              const displayCurrency = cashCurrency ?? baseCurrency;
              return (
                <tr key={f.key} className="border-b border-border">
                  <td className="px-3 py-2 text-sm text-text-primary">{f.label}</td>
                  <td className="px-3 py-2 text-right text-sm text-text-secondary">
                    {formatMoney(expected, displayCurrency)}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={counted || ''}
                      readOnly={!!cashCurrency}
                      disabled={!!cashCurrency && counted === 0}
                      onChange={(e) => handleCountedChange(f.key, e.target.value)}
                      className="ml-auto block w-full max-w-32 min-w-0 rounded border border-border bg-canvas px-2 py-1 text-right text-sm tabular-nums text-text-primary focus:border-accent focus:outline-none"
                    />
                  </td>
                  <td
                    className={`px-3 py-2 text-right text-sm font-medium ${
                      diff === 0 ? 'text-success' : 'text-error'
                    }`}
                  >
                    {diff >= 0 ? '+' : ''}
                    {formatMoney(diff, displayCurrency)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border font-bold">
              <td className="px-3 py-2 text-sm text-text-primary">{t('cash.audit.difference')}</td>
              <td colSpan={2} />
              <td
                className={`px-3 py-2 text-right text-sm ${
                  (audit.isBalanced ?? false) ? 'text-success' : 'text-error'
                }`}
              >
                {audit.difference !== null
                  ? `${audit.difference >= 0 ? '+' : ''}${formatMoney(audit.difference, baseCurrency)}`
                  : '—'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {Object.keys(audit.expectedDigitalByCurrency).length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Digital por moneda (confirmar con billetera/cuenta)
          </p>
          <table className="w-full min-w-[420px] border-collapse">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wider text-text-secondary">
                <th className="px-3 py-2 text-left font-medium">Moneda</th>
                <th className="px-3 py-2 text-right font-medium">Monto</th>
                <th className="px-3 py-2 text-right font-medium">Base</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(audit.expectedDigitalByCurrency).map(([currency, entry]) => (
                <tr key={currency} className="border-b border-border">
                  <td className="px-3 py-2 text-sm text-text-primary">{currency}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-text-secondary">
                    {formatMoney(entry.amount, currency)}
                  </td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-text-secondary">
                    {formatMoney(entry.baseAmount, baseCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-text-secondary">Diferencia física de efectivo</span>
          <span
            className={`text-sm font-semibold ${cashDifference === 0 ? 'text-success' : cashDifference > 0 ? 'text-warning' : 'text-error'}`}
          >
            {cashDifference >= 0 ? '+' : ''}
            {formatMoney(cashDifference, baseCurrency)}
          </span>
        </div>
        {cashDifference !== 0 && (
          <label className="mt-3 grid gap-1 text-xs font-medium text-text-secondary">
            Justificación obligatoria
            <textarea
              rows={2}
              value={audit.closingNote}
              onChange={(event) => setClosingNote(event.target.value)}
              placeholder={
                cashDifference > 0
                  ? 'Ej. Sobrante por propina no registrada'
                  : 'Ej. Faltó cambio al dar vuelto'
              }
              className="resize-none rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary"
            />
          </label>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div>
          {audit.isBalanced === true && (
            <span className="rounded bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
              {t('cash.audit.balanced')}
            </span>
          )}
          {audit.isBalanced === false && (
            <span className="rounded bg-error/10 px-2 py-0.5 text-xs font-medium text-error">
              {t('cash.audit.unbalanced')}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={reject}
            className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-text-secondary hover:bg-surface-hover"
          >
            {t('cash.audit.reject')}
          </button>
          <button
            onClick={async () => {
              await onApprove?.();
              approve();
            }}
            disabled={audit.countedCash === null || needsNote}
            className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('cash.audit.approve')}
          </button>
        </div>
      </div>
    </div>
  );
}
