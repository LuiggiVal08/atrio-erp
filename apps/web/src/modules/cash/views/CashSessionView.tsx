import { isAxiosError } from 'axios';
import { Banknote } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Drawer } from '@/core/components/Drawer';
import { CashSessionReportsModal } from '@/modules/cash/components/CashSessionReportsModal';
import {
  useCashDenominations,
  useCashSessionSummary,
  useCloseCashSession,
  useGenerateXReport,
  useSubmitCashCounts,
} from '@/modules/cash/hooks/useCashSession';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { getCurrencyDigits, getCurrencyName, getCurrencySymbol } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';

type CountMap = Record<string, number>;

interface DigitalGroup {
  key: string;
  destinationName: string;
  method: string;
  currency: string;
  received: number;
  paid: number;
  references: string[];
}

const MASK = '••••';
const TOLERANCE = 0.01;

const errorMessage = (error: unknown, fallback: string) => {
  if (!isAxiosError<{ message?: string | string[] }>(error)) return fallback;
  const message = error.response?.data?.message;
  return Array.isArray(message) ? message.join(', ') : message || fallback;
};

export function CashSessionView() {
  const { t } = useTranslation();
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const summaryQuery = useCashSessionSummary(sessionId);
  const denominationsQuery = useCashDenominations();
  const submitCounts = useSubmitCashCounts(sessionId ?? '');
  const closeSession = useCloseCashSession(sessionId ?? '');
  const generateX = useGenerateXReport(sessionId ?? '');
  const [counts, setCounts] = useState<CountMap>({});
  const [justification, setJustification] = useState('');
  const [error, setError] = useState('');
  const [breakdownCurrency, setBreakdownCurrency] = useState<string | null>(null);
  const [showReports, setShowReports] = useState(false);

  const summary = summaryQuery.data;
  const denominations = useMemo(() => denominationsQuery.data ?? [], [denominationsQuery.data]);
  const isOpen = summary?.status === 'OPEN' || summary?.status === 'open';
  const blindClose = !!summary?.blindClose;
  const countsSubmitted = !!summary?.countsSubmittedAt;
  const canReveal = !blindClose || countsSubmitted || !isOpen;

  useEffect(() => {
    if (!summary?.counts?.length) return;
    const next: CountMap = {};
    for (const count of summary.counts) {
      if (count.countType !== 'CLOSING') continue;
      next[`${count.currency}:${count.denomValue}`] = count.quantity;
    }
    setCounts(next);
  }, [summary?.id, summary?.counts]);

  const groupedDenominations = useMemo(() => {
    const grouped: Record<string, number[]> = {};
    for (const denomination of denominations) {
      grouped[denomination.currency] ??= [];
      grouped[denomination.currency].push(denomination.denomValue);
    }
    for (const currency of Object.keys(grouped)) {
      grouped[currency].sort((a, b) => b - a);
    }
    return grouped;
  }, [denominations]);

  const countedByCurrency = useMemo(() => {
    const result: Record<string, number> = {};
    for (const [key, quantity] of Object.entries(counts)) {
      const [currency, denomination] = key.split(':');
      result[currency] = (result[currency] ?? 0) + Number(denomination) * quantity;
    }
    return result;
  }, [counts]);

  const currencies = useMemo(() => {
    const values = new Set<string>();
    for (const source of [
      summary?.openingByCurrency,
      summary?.movementsNetByCurrency,
      summary?.cashByCurrency.expected,
      summary?.cashByCurrency.counted,
      summary?.cashByCurrency.difference,
      countedByCurrency,
      groupedDenominations,
    ]) {
      if (source) for (const currency of Object.keys(source)) values.add(currency);
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [summary, countedByCurrency, groupedDenominations]);

  const digitalGroups = useMemo(() => {
    const groups = new Map<string, DigitalGroup>();
    for (const line of summary?.digital ?? []) {
      const key = [
        line.destinationType,
        line.destinationId ?? line.destinationName,
        line.currency,
        line.method,
      ].join('|');
      const group = groups.get(key) ?? {
        key,
        destinationName: line.destinationName,
        method: line.method,
        currency: line.currency,
        received: 0,
        paid: 0,
        references: [],
      };
      group.received += Number(line.received) || 0;
      group.paid += Number(line.paid) || 0;
      const reference = line.paymentReference ?? line.documentId;
      if (reference && !group.references.includes(reference)) group.references.push(reference);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [summary?.digital]);

  const differenceByCurrency = summary?.cashByCurrency.difference ?? {};
  const hasDiscrepancy = Object.values(differenceByCurrency).some(
    (value) => Math.abs(value) > TOLERANCE,
  );

  const denominationsFor = (currency: string) => {
    const values = new Set(groupedDenominations[currency] ?? []);
    for (const count of summary?.counts ?? []) {
      if (count.currency === currency && count.countType === 'CLOSING')
        values.add(count.denomValue);
    }
    return [...values].sort((a, b) => b - a);
  };

  const differenceLabel = (difference: number) => {
    if (Math.abs(difference) <= TOLERANCE) return t('cash.session.balanced');
    return difference > 0 ? t('cash.session.surplus') : t('cash.session.shortage');
  };

  const differenceClass = (difference: number) => {
    if (Math.abs(difference) <= TOLERANCE) return 'bg-success/10 text-success';
    return difference > 0 ? 'bg-warning/10 text-warning' : 'bg-error/10 text-error';
  };

  const handleBreakdownConfirm = (currency: string, confirmedCounts: CountMap) => {
    setCounts((current) => {
      const preserved = Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(`${currency}:`)),
      );
      return { ...preserved, ...confirmedCounts };
    });
    setBreakdownCurrency(null);
  };

  const handleSubmitCounts = async () => {
    if (!sessionId) return;
    setError('');
    try {
      await submitCounts.mutateAsync({
        countType: 'CLOSING',
        counts: Object.entries(counts)
          .filter(([, quantity]) => quantity > 0)
          .map(([key, quantity]) => {
            const [currency, denomination] = key.split(':');
            return { currency, denomination: Number(denomination), quantity };
          }),
      });
    } catch (submitError) {
      setError(errorMessage(submitError, 'No se pudo registrar el conteo'));
    }
  };

  const handleClose = async () => {
    if (!sessionId) return;
    setError('');
    try {
      const result = await closeSession.mutateAsync({
        justificationNote: justification.trim() || undefined,
      });
      const zReport = result?.zReport;
      if (zReport?.id) navigate(`/cash/reports/${zReport.id}`);
    } catch (closeError) {
      setError(errorMessage(closeError, 'No se pudo cerrar el turno'));
    }
  };

  const handleGenerateX = async () => {
    if (!sessionId) return;
    setError('');
    try {
      const report = await generateX.mutateAsync();
      if (report?.id) navigate(`/cash/reports/${report.id}`);
    } catch (xError) {
      setError(errorMessage(xError, 'No se pudo generar el corte X'));
    }
  };

  if (summaryQuery.isPending) {
    return <div className="p-6 text-sm text-text-secondary">{t('cash.session.loading')}</div>;
  }
  if (summaryQuery.isError || !summary) {
    return <div className="p-6 text-sm text-error">{t('cash.session.loadError')}</div>;
  }

  return (
    <div className="flex h-full flex-col overflow-auto p-6">
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
        >
          {error}
        </p>
      )}

      <section className="mb-5 rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <h1 className="text-sm font-semibold text-text-primary">{t('cash.session.header')}</h1>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">Caja</p>
            <p className="mt-1 text-sm font-semibold text-text-primary">
              {summary.register?.name ?? '—'} · {summary.register?.code ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">Sucursal</p>
            <p className="mt-1 text-sm text-text-primary">
              {summary.register?.branch?.name ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">
              {t('cash.session.cashier')}
            </p>
            <p className="mt-1 text-sm text-text-primary">{summary.user?.name ?? '—'}</p>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-text-secondary">
                {isOpen ? t('cash.session.openedAt') : t('cash.session.closedAt')}
              </p>
              <p className="mt-1 text-sm text-text-primary">
                {new Date(
                  isOpen ? summary.openedAt : (summary.closedAt ?? summary.openedAt),
                ).toLocaleString('es-VE')}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                isOpen ? 'bg-success/10 text-success' : 'bg-surface-hover text-text-secondary'
              }`}
            >
              {isOpen ? t('cash.session.statusOpen') : t('cash.session.statusClosed')}
            </span>
          </div>
        </div>
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-sm font-semibold text-text-primary">{t('cash.session.cash')}</h2>
            <span className="text-xs text-text-secondary">
              {countsSubmitted ? t('cash.session.countRegistered') : t('cash.session.countPending')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-text-secondary">
                  <th className="px-4 py-3 font-medium">{t('cash.session.currency')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('cash.session.opening')}</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t('cash.session.netMovements')}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">{t('cash.session.expected')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('cash.session.counted')}</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t('cash.session.difference')}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t('cash.session.breakdown')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {currencies.map((currency) => {
                  const opening = summary.openingByCurrency[currency] ?? 0;
                  const expected = summary.cashByCurrency.expected[currency] ?? 0;
                  const net = summary.movementsNetByCurrency[currency] ?? expected - opening;
                  const counted = countedByCurrency[currency] ?? 0;
                  const difference = differenceByCurrency[currency] ?? counted - expected;

                  return (
                    <FragmentRow key={currency}>
                      <tr className="border-b border-border/60">
                        <td className="px-4 py-3 font-semibold text-text-primary">{currency}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-text-secondary">
                          {formatMoney(opening, currency)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-text-secondary">
                          {canReveal ? formatMoney(net, currency) : MASK}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-text-secondary">
                          {canReveal ? formatMoney(expected, currency) : MASK}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-text-primary">
                          {formatMoney(counted, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canReveal ? (
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${differenceClass(difference)}`}
                            >
                              {formatMoney(difference, currency)} · {differenceLabel(difference)}
                            </span>
                          ) : (
                            MASK
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setBreakdownCurrency(currency)}
                            className="rounded-lg border border-border px-2.5 py-1 text-xs text-text-secondary hover:border-accent hover:text-accent"
                            aria-label={`${t('cash.session.breakdown')} ${currency}`}
                          >
                            +
                          </button>
                        </td>
                      </tr>
                    </FragmentRow>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
            <p className="text-xs text-text-secondary">
              {blindClose
                ? t('cash.session.blindCloseHint')
                : t('cash.session.expectedAvailableHint')}
            </p>
            <button
              type="button"
              onClick={() => void handleSubmitCounts()}
              disabled={!isOpen || submitCounts.isPending}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
            >
              {t('cash.session.submitCounts')}
            </button>
          </div>
        </section>

        <aside className="rounded-xl border border-border bg-surface p-5">
          <div className="space-y-4">
            {hasDiscrepancy && canReveal && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                {t('cash.session.discrepancyHint')}
              </p>
            )}
            {summary.justificationNote && !isOpen && (
              <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                {t('cash.session.justification')}: {summary.justificationNote}
              </p>
            )}

            <label className="grid gap-2 text-xs font-medium text-text-secondary">
              {t('cash.session.justification')}
              <textarea
                rows={4}
                value={justification}
                disabled={!isOpen}
                onChange={(event) => setJustification(event.target.value)}
                placeholder={t('cash.session.justificationPlaceholder')}
                className="min-h-24 resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowReports(true)}
                className="w-full rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                Reportes de la sesión
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateX()}
                disabled={!isOpen || generateX.isPending}
                className="w-full rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                Generar corte X (parcial)
              </button>
              <button
                type="button"
                onClick={() => void handleClose()}
                disabled={!isOpen || closeSession.isPending || (blindClose && !countsSubmitted)}
                className="w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t('cash.session.close')}
              </button>
            </div>

            <p className="text-center text-[11px] text-text-secondary">
              {t('cash.session.closeHint')}
            </p>
          </div>
        </aside>
      </div>

      {breakdownCurrency !== null && (
        <DenominationBreakdownDrawer
          key={breakdownCurrency}
          currency={breakdownCurrency}
          registerName={summary.register?.name ?? '—'}
          denominations={denominationsFor(breakdownCurrency)}
          counts={counts}
          sessionOpen={isOpen}
          onCancel={() => setBreakdownCurrency(null)}
          onConfirm={(confirmedCounts) =>
            handleBreakdownConfirm(breakdownCurrency, confirmedCounts)
          }
        />
      )}

      <section className="mt-5 rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <h2 className="text-sm font-semibold text-text-primary">{t('cash.session.digital')}</h2>
        </div>
        <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
          {digitalGroups.length === 0 && (
            <p className="col-span-full py-6 text-center text-xs text-text-secondary">
              {t('cash.session.noDigital')}
            </p>
          )}
          {digitalGroups.map((group) => (
            <div key={group.key} className="rounded-lg border border-border p-4">
              <p className="truncate text-sm font-semibold text-text-primary">
                {group.destinationName}
              </p>
              <p className="mt-0.5 text-[11px] text-text-secondary">
                {group.method} · {group.currency}
              </p>
              <div className="mt-3 flex items-center justify-between gap-3 text-xs">
                <span className="text-text-secondary">{t('cash.session.received')}</span>
                <span className="font-semibold tabular-nums text-success">
                  {formatMoney(group.received, group.currency)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3 text-xs">
                <span className="text-text-secondary">{t('cash.session.paid')}</span>
                <span className="font-semibold tabular-nums text-text-primary">
                  {formatMoney(group.paid, group.currency)}
                </span>
              </div>
              {group.references.length > 0 && (
                <p className="mt-2 truncate text-[10px] text-text-secondary">
                  {group.references.join(' · ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
      <CashSessionReportsModal
        open={showReports}
        onClose={() => setShowReports(false)}
        sessionId={sessionId ?? null}
        title={`Reportes · ${summary.register?.name ?? 'Caja'}`}
      />
    </div>
  );
}

interface DenominationBreakdownDrawerProps {
  currency: string;
  registerName: string;
  denominations: number[];
  counts: CountMap;
  sessionOpen: boolean;
  onCancel: () => void;
  onConfirm: (counts: CountMap) => void;
}

function DenominationBreakdownDrawer({
  currency,
  registerName,
  denominations,
  counts,
  sessionOpen,
  onCancel,
  onConfirm,
}: DenominationBreakdownDrawerProps) {
  const { t, locale } = useTranslation();
  const [draft, setDraft] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const denomination of denominations) {
      const quantity = counts[`${currency}:${denomination}`] ?? 0;
      if (quantity > 0) initial[String(denomination)] = quantity;
    }
    return initial;
  });

  const symbol = getCurrencySymbol(currency);
  const currencyName = getCurrencyName(currency, locale);
  const currencySupportsCents = getCurrencyDigits(currency) > 0;
  const total = denominations.reduce(
    (sum, denomination) => sum + denomination * (draft[String(denomination)] ?? 0),
    0,
  );
  const title = `${t('cash.session.breakdownDenominations')} - ${symbol} ${currencyName}`;
  const formattedTotal = formatMoney(total, currency);

  const wholeDenominations = currencySupportsCents
    ? denominations.filter((denomination) => denomination >= 1)
    : denominations;
  const fractionalDenominations = currencySupportsCents
    ? denominations.filter((denomination) => denomination < 1)
    : [];

  const setQuantity = (denomination: number, value: string) => {
    const key = String(denomination);
    const quantity = Math.max(0, Math.floor(Number(value) || 0));
    setDraft((current) => ({ ...current, [key]: quantity }));
  };

  const adjustQuantity = (denomination: number, delta: number) => {
    const key = String(denomination);
    setDraft((current) => ({
      ...current,
      [key]: Math.max(0, (current[key] ?? 0) + delta),
    }));
  };

  const handleConfirm = () => {
    const confirmedCounts: CountMap = {};
    for (const denomination of denominations) {
      const key = String(denomination);
      const quantity = draft[key] ?? 0;
      if (quantity <= 0) continue;
      confirmedCounts[`${currency}:${denomination}`] = quantity;
    }
    onConfirm(confirmedCounts);
  };

  const renderDenomination = (denomination: number) => {
    const key = String(denomination);
    const quantity = draft[key] ?? 0;
    const denominationLabel = denomination.toLocaleString(locale || 'es');
    const formattedDenomination = formatMoney(denomination, currency);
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
              onClick={() => adjustQuantity(denomination, -1)}
              disabled={!sessionOpen || quantity === 0}
              className="px-2.5 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
              aria-label={`${t('cash.session.reduceQuantity')} ${denominationLabel}`}
            >
              −
            </button>
            <input
              type="number"
              min="0"
              step="1"
              disabled={!sessionOpen}
              value={quantity}
              onChange={(event) => setQuantity(denomination, event.target.value)}
              className="w-14 border-x border-border bg-canvas px-1 py-1.5 text-center text-sm tabular-nums text-text-primary disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={quantityLabel}
            />
            <button
              type="button"
              onClick={() => adjustQuantity(denomination, 1)}
              disabled={!sessionOpen}
              className="px-2.5 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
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

  const coinsAndFractionsSeparator = currencySupportsCents ? (
    <tr key="coins-and-fractions" className="border-0">
      <td colSpan={3} className="py-0">
        <div
          className="my-4 flex items-center gap-3"
          aria-label={t('cash.session.coinsAndFractions')}
        >
          <hr className="h-px flex-1 border-0 bg-border" aria-hidden="true" />
          <span className="text-[11px] font-medium text-text-secondary">
            {t('cash.session.coinsAndFractions')}
          </span>
          <hr className="h-px flex-1 border-0 bg-border" aria-hidden="true" />
        </div>
      </td>
    </tr>
  ) : null;

  return (
    <Drawer
      open
      title={title}
      icon={<Banknote size={18} aria-hidden="true" />}
      onClose={onCancel}
      footer={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-text-secondary" aria-live="polite">
            {t('cash.session.totalCounted')} {currency}:{' '}
            <strong className="tabular-nums text-text-primary">{formattedTotal}</strong>
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!sessionOpen}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('cash.session.confirmApply')} ({formattedTotal})
            </button>
          </div>
        </div>
      }
    >
      <div className="pb-2">
        <p className="text-sm font-medium text-text-primary">
          {registerName} - {t('cash.session.breakdownPhysicalBills')}
        </p>
        <table className="mt-4 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-text-secondary">
              <th className="pb-2 pr-3 font-medium">{t('cash.session.denomination')}</th>
              <th className="px-3 pb-2 font-medium">{t('cash.session.quantityBills')}</th>
              <th className="pb-2 pl-3 text-right font-medium">{t('cash.session.subtotal')}</th>
            </tr>
          </thead>
          <tbody>
            {wholeDenominations.map(renderDenomination)}
            {coinsAndFractionsSeparator}
            {fractionalDenominations.map(renderDenomination)}
          </tbody>
        </table>
      </div>
    </Drawer>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
