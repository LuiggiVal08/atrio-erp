import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyLabel, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import { useCashAuditStore } from '@/modules/cash/store/cash-audit-store';
import type { CashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

interface CashTurnSummaryProps {
  detail?: CashRegisterDetail | null;
  isLoading?: boolean;
}

export function CashTurnSummary({ detail, isLoading }: CashTurnSummaryProps) {
  const { t, locale } = useTranslation();
  const { audit } = useCashAuditStore();
  const baseCurrency = useBaseCurrency();

  const totals = detail?.totals;
  const expectedByCurrency = totals?.expectedCashByCurrency ?? { [baseCurrency]: totals?.expectedCash ?? 0 };
  const countedByCurrency = audit?.countedCashByCurrency ?? {};
  const rates = totals?.ratesToBase ?? {};
  const digitalEntries = totals?.digitalByCurrency ?? [];

  const expectedBase = totals?.expectedCashBase ?? expectedByCurrency[baseCurrency] ?? 0;
  const countedBase = audit
    ? Object.entries(countedByCurrency).reduce(
      (sum, [currency, amount]) => sum + amount * (rates[normalizeCurrency(currency)] ?? 1),
      0,
    )
    : 0;
  const digitalBase = totals?.digitalBase ?? digitalEntries.reduce(
    (sum, entry) => sum + entry.baseAmount,
    0,
  );
  const currencies = Array.from(new Set([
    ...Object.keys(expectedByCurrency),
    ...Object.keys(countedByCurrency),
  ]));

  if (isLoading) {
    return <p className="py-6 text-center text-sm text-text-secondary">{t('common.loading')}</p>;
  }

  if (!detail) {
    return <p className="py-6 text-center text-sm text-text-secondary">{t('cash.audit.summaryNoData')}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-featured-border bg-featured p-3">
          <p className="text-xs font-medium text-accent-secondary">{t('cash.audit.expectedCashBase')}</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
            {formatMoney(expectedBase, baseCurrency)}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {t('cash.audit.openingBalance')}: {formatMoney(totals?.openingBalance ?? 0, baseCurrency)}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <p className="text-xs text-text-secondary">{t('cash.audit.registeredDigital')}</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
            {formatMoney(digitalBase, baseCurrency)}
          </p>
        </div>
        {audit && (
          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-xs text-text-secondary">{t('cash.audit.countedCashBase')}</p>
            <p className={`mt-1 text-lg font-bold tabular-nums ${
              countedBase - expectedBase === 0 ? 'text-success' : 'text-warning'
            }`}>
              {formatMoney(countedBase, baseCurrency)}
            </p>
          </div>
        )}
        <div
          className="rounded-lg border border-border bg-surface p-3"
          title={t('cash.audit.accumulatedBalanceHint')}
        >
          <p className="text-xs text-text-secondary">{t('cash.audit.accumulatedBalance')} ⓘ</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
            {formatMoney(totals?.currentBalance ?? 0, baseCurrency)}
          </p>
        </div>
      </div>

      {(totals?.unpricedCurrencies?.length ?? 0) > 0 && (
        <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning">
          {t('cash.audit.missingRates')}: {totals?.unpricedCurrencies?.join(', ')}
        </div>
      )}

      <section className="rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <h3 className="text-sm font-semibold text-text-primary">{t('cash.audit.perCurrency')}</h3>
        </div>
        <div className="overflow-x-auto">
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
                const expected = expectedByCurrency[rawCurrency] ?? expectedByCurrency[currency] ?? 0;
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
                    <td className="px-3 py-2 text-right text-sm tabular-nums text-text-primary">
                      {audit ? formatMoney(counted, currency) : '—'}
                    </td>
                    <td className={`px-3 py-2 text-right text-sm tabular-nums ${
                      !audit || difference === 0 ? 'text-text-secondary' : 'text-warning'
                    }`}>
                      {audit ? `${difference >= 0 ? '+' : ''}${formatMoney(difference, currency)}` : '—'}
                    </td>
                    <td className="px-5 py-2 text-right text-xs tabular-nums text-text-secondary">
                      {currency === baseCurrency ? '1' : (rates[currency] ?? 1).toLocaleString(locale || 'es')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {digitalEntries.length > 0 && (
        <section className="rounded-xl border border-border bg-surface">
          <div className="border-b border-border px-5 py-3">
            <h3 className="text-sm font-semibold text-text-primary">{t('cash.audit.digitalByCurrency')}</h3>
          </div>
          <div className="divide-y divide-border">
            {digitalEntries.map((entry) => {
              const currency = normalizeCurrency(entry.currency);
              return (
                <div key={currency} className="flex items-center justify-between px-5 py-2 text-sm">
                  <span className="text-text-secondary">{getCurrencyLabel(currency, locale || 'es')}</span>
                  <span className="tabular-nums text-text-primary">
                    {formatMoney(entry.amount, currency)}
                    <span className="ml-3 text-xs text-text-muted">
                      {t('cash.audit.base')} {formatMoney(entry.baseAmount, baseCurrency)}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
