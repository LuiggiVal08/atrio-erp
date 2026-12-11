import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyLabel, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import { useCashAuditStore } from '@/modules/cash/store/cash-audit-store';
import type { CashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

export type MovementGroup = 'cash' | 'digital';
export type CashTurnSummarySection = 'all' | 'kpis' | 'summary';

interface CashTurnSummaryProps {
  detail?: CashRegisterDetail | null;
  isLoading?: boolean;
  movementGroup?: MovementGroup;
  onMovementGroupChange?: (group: MovementGroup) => void;
  onOpenConteo?: () => void;
  section?: CashTurnSummarySection;
}

export function CashTurnSummary({
  detail,
  isLoading,
  movementGroup = 'cash',
  onMovementGroupChange,
  onOpenConteo,
  section = 'all',
}: CashTurnSummaryProps) {
  const { t, locale } = useTranslation();
  const { audit } = useCashAuditStore();
  const baseCurrency = useBaseCurrency();

  const totals = detail?.totals;
  const expectedByCurrency = totals?.expectedCashByCurrency ?? {
    [baseCurrency]: totals?.expectedCash ?? 0,
  };
  const countedByCurrency = audit?.countedCashByCurrency ?? {};
  const rates = totals?.ratesToBase ?? {};
  const digitalEntries = totals?.digitalByCurrency ?? [];

  const expectedBase = totals?.expectedCashBase ?? expectedByCurrency[baseCurrency] ?? 0;
  const digitalBase =
    totals?.digitalBase ?? digitalEntries.reduce((sum, entry) => sum + entry.baseAmount, 0);
  const totalBase = expectedBase + digitalBase;
  const normalizedBaseCurrency = normalizeCurrency(baseCurrency);
  const usdRate = normalizedBaseCurrency === 'USD' ? 1 : Number(rates.USD ?? rates.Usd ?? 0);
  const approxUsd = usdRate > 0 ? totalBase / usdRate : null;
  const currencies = Array.from(
    new Set([...Object.keys(expectedByCurrency), ...Object.keys(countedByCurrency)]),
  );

  const showKpis = section === 'all' || section === 'kpis';
  const showSummary = section === 'all' || section === 'summary';

  if (isLoading) {
    return <p className="py-6 text-center text-sm text-text-secondary">{t('common.loading')}</p>;
  }

  if (!detail) {
    return (
      <p className="py-6 text-center text-sm text-text-secondary">
        {t('cash.audit.summaryNoData')}
      </p>
    );
  }

  const kpis = (
    <div className="grid w-full grid-cols-1 gap-3 md:grid-cols-3">
      <div className="rounded-lg border border-border bg-surface p-3">
        <p className="text-xs text-text-secondary">{t('cash.audit.expectedCashBase')}</p>
        <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
          {formatMoney(expectedBase, baseCurrency)}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          {t('cash.audit.openingBalance')}: {formatMoney(totals?.openingBalance ?? 0, baseCurrency)}{' '}
          · Ventas en efectivo
        </p>
      </div>
      <div className="rounded-lg border border-border bg-surface p-3">
        <p className="text-xs text-text-secondary">{t('cash.audit.registeredDigital')}</p>
        <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
          {formatMoney(digitalBase, baseCurrency)}
        </p>
        <p className="mt-1 text-xs text-text-muted">Punto de venta, pago móvil y transferencias</p>
      </div>
      <div className="rounded-lg border border-border bg-surface p-3">
        <p className="text-xs text-text-secondary">Total del turno</p>
        <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
          {formatMoney(totalBase, baseCurrency)}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          Efectivo + Digital
          {approxUsd != null
            ? ` · Equiv. aprox. US$ ${approxUsd.toLocaleString(locale || 'es', { maximumFractionDigits: 2 })}`
            : ''}
        </p>
      </div>
    </div>
  );

  const summary = (
    <section className="rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h3 className="text-sm font-semibold text-text-primary">
          Resumen por moneda (Estado del turno)
        </h3>
        <div
          role="group"
          aria-label="Tipo de movimientos"
          className="inline-flex shrink-0 rounded-lg border border-border bg-surface p-0.5 text-xs"
        >
          <button
            type="button"
            aria-pressed={movementGroup === 'cash'}
            onClick={() => onMovementGroupChange?.('cash')}
            className="min-h-9 rounded-md px-3 py-1.5 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            Efectivo
          </button>
          <button
            type="button"
            aria-pressed={movementGroup === 'digital'}
            onClick={() => onMovementGroupChange?.('digital')}
            className="min-h-9 rounded-md px-3 py-1.5 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            Digital
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        {movementGroup === 'digital' ? (
          <table className="w-full min-w-[480px] border-collapse">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wider text-text-secondary">
                <th className="px-5 py-2 text-left font-medium">{t('cash.audit.cash')}</th>
                <th className="px-3 py-2 text-right font-medium">Recibido</th>
                <th className="px-5 py-2 text-right font-medium">{t('cash.audit.base')}</th>
              </tr>
            </thead>
            <tbody>
              {digitalEntries.map((entry) => {
                const currency = normalizeCurrency(entry.currency);
                return (
                  <tr key={currency} className="border-b border-border last:border-b-0">
                    <td className="px-5 py-2 text-sm text-text-primary">
                      {getCurrencyLabel(currency, locale || 'es')}
                    </td>
                    <td className="px-3 py-2 text-right text-sm tabular-nums text-text-primary">
                      {formatMoney(entry.amount, currency)}
                    </td>
                    <td className="px-5 py-2 text-right text-sm tabular-nums text-text-secondary">
                      {formatMoney(entry.baseAmount, baseCurrency)}
                    </td>
                  </tr>
                );
              })}
              {digitalEntries.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-5 py-8 text-center text-sm text-text-secondary">
                    No hay cobros digitales en este turno.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[480px] border-collapse">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wider text-text-secondary">
                <th className="px-5 py-2 text-left font-medium">{t('cash.audit.cash')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('cash.audit.expected')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('cash.audit.counted')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('cash.audit.difference')}</th>
                <th className="px-5 py-2 text-right font-medium">{t('cash.audit.rate')}</th>
              </tr>
            </thead>
            <tbody>
              {currencies.map((rawCurrency) => {
                const currency = normalizeCurrency(rawCurrency);
                const expected =
                  expectedByCurrency[rawCurrency] ?? expectedByCurrency[currency] ?? 0;
                const counted = countedByCurrency[rawCurrency] ?? countedByCurrency[currency] ?? 0;
                const difference = audit ? counted - expected : 0;
                return (
                  <tr key={currency} className="border-b border-border last:border-b-0">
                    <td className="px-5 py-2 text-sm text-text-primary">
                      {getCurrencyLabel(currency, locale || 'es')}
                    </td>
                    <td className="px-3 py-2 text-right text-sm tabular-nums text-text-secondary">
                      {formatMoney(expected, currency)}
                    </td>
                    <td className="px-3 py-2 text-right text-sm tabular-nums font-medium text-text-primary">
                      {audit ? formatMoney(counted, currency) : '—'}
                    </td>
                    <td
                      className={`px-3 py-2 text-right text-sm tabular-nums ${
                        !audit || difference === 0 ? 'text-text-secondary' : 'text-warning'
                      }`}
                    >
                      {audit
                        ? `${difference >= 0 ? '+' : ''}${formatMoney(difference, currency)}`
                        : '—'}
                    </td>
                    <td className="px-5 py-2 text-right text-xs tabular-nums text-text-secondary">
                      {currency === baseCurrency
                        ? '1'
                        : (rates[currency] ?? 1).toLocaleString(locale || 'es')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-success/30 bg-success/5 px-5 py-3">
        <p className="text-xs text-text-secondary">Conteo y arqueo pendiente para este turno</p>
        <button
          type="button"
          onClick={onOpenConteo}
          className="rounded-lg border border-success/40 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success hover:bg-success/20"
        >
          Ir a conteo y cierre →
        </button>
      </div>
    </section>
  );

  return (
    <div className="w-full space-y-4">
      {showKpis && kpis}
      {(totals?.unpricedCurrencies?.length ?? 0) > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          {t('cash.audit.missingRates')}: {totals?.unpricedCurrencies?.join(', ')}
        </div>
      )}
      {showSummary && summary}
    </div>
  );
}
