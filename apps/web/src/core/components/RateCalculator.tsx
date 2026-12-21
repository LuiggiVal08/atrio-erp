import { Calculator, Copy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { toastService } from '@/core/services/toast-service';
import { useTenantCurrencies } from '@/modules/localization/hooks/useCurrencyConfig';
import type { CurrencyRate } from '@/modules/localization/hooks/useCurrencyRates';
import {
  getCurrencyDigits,
  getCurrencyLocale,
  getCurrencyName,
  getCurrencySymbol,
  normalizeCurrency,
} from '@/shared/lib/currency';
import {
  resolveConversionRateDetails,
  type ConversionRateDetails,
} from '@/shared/lib/currency-conversion';
import { formatNumber } from '@/shared/lib/format';

interface RateCalculatorProps {
  rates: readonly CurrencyRate[];
  baseCurrency: string;
  foreignCurrency: string;
  onClose: () => void;
  activeCurrencies?: readonly string[];
}

const QUICK_AMOUNTS = [5, 10, 20, 50, 100] as const;
const SUMMARY_LOCALE = 'es-VE';

const CURRENCY_FLAGS: Record<string, string> = {
  USD: '🇺🇸',
  VES: '🇻🇪',
  VED: '🇻🇪',
  COP: '🇨🇴',
  EUR: '🇪🇺',
  ARS: '🇦🇷',
  BRL: '🇧🇷',
  CAD: '🇨🇦',
  CLP: '🇨🇱',
  CNY: '🇨🇳',
  CRC: '🇨🇷',
  DOP: '🇩🇴',
  GBP: '🇬🇧',
  JPY: '🇯🇵',
  MXN: '🇲🇽',
  PEN: '🇵🇪',
  UYU: '🇺🇾',
};

function normalizeCode(code?: string | null): string {
  return normalizeCurrency(code, '').trim().toUpperCase();
}

function currencyDisplayName(code: string): string {
  if (code === 'USD') return 'Dólar Estadounidense';
  return getCurrencyName(code);
}

function currencyOptionLabel(code: string): string {
  const flag = CURRENCY_FLAGS[code] ? `${CURRENCY_FLAGS[code]} ` : '';
  return `${flag}${code} · ${currencyDisplayName(code)}`;
}

function numericValue(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function sourcePreview(value: number, currency: string): string {
  const symbol = currency === 'USD' ? '$' : getCurrencySymbol(currency);
  const formatted = formatNumber(value, getCurrencyDigits(currency), SUMMARY_LOCALE);
  return [symbol, formatted].filter(Boolean).join(' ');
}

function formatConversionRate(value: number, locale: string): string {
  const fractionDigits = Math.abs(value) < 1 ? 6 : 2;
  return formatNumber(value, fractionDigits, locale);
}

function parseRateDate(value: string): Date | null {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function localDateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isSameLocalDay(value: Date, now: Date): boolean {
  return localDateKey(value) === localDateKey(now);
}

function isSameUtcDay(value: Date, now: Date): boolean {
  return (
    value.getUTCFullYear() === now.getUTCFullYear() &&
    value.getUTCMonth() === now.getUTCMonth() &&
    value.getUTCDate() === now.getUTCDate()
  );
}

function formatRateValidity(asOf?: string | null, details?: ConversionRateDetails | null): string {
  if (details?.kind === 'identity') return 'Equivalencia 1:1';
  if (!asOf) return 'Vigente';
  const parsed = parseRateDate(asOf);
  if (!parsed) return 'Vigente';
  const now = new Date();
  const dateOnlyKey = asOf.slice(0, 10);
  if (isSameLocalDay(parsed, now) || isSameUtcDay(parsed, now) || dateOnlyKey === localDateKey(now))
    return 'Vigente hoy';
  const formattedDate = parsed.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return `Vigente ${formattedDate}`;
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand?.('copy') ?? false;
  textarea.remove();
  if (!copied) throw new Error('Clipboard unavailable');
}

export function RateCalculator({
  rates,
  baseCurrency,
  foreignCurrency,
  onClose,
  activeCurrencies,
}: RateCalculatorProps) {
  const base = normalizeCode(baseCurrency) || 'VES';
  const foreign = normalizeCode(foreignCurrency) || 'USD';
  const [amount, setAmount] = useState('10');
  const [sourceCurrency, setSourceCurrency] = useState(foreign);
  const [destinationCurrency, setDestinationCurrency] = useState(base);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const rootRef = useRef<HTMLDialogElement>(null);
  const copyResetRef = useRef<number | null>(null);

  const tenantCurrencyQuery = useTenantCurrencies();
  const queriedCurrencies = useMemo(() => {
    const rows = Array.isArray(tenantCurrencyQuery.data) ? tenantCurrencyQuery.data : [];
    return rows
      .filter((currency) => currency.isBase || currency.isEnabled)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((currency) => normalizeCode(currency.currency))
      .filter(Boolean);
  }, [tenantCurrencyQuery.data]);

  const companyCurrencies = useMemo(() => {
    const provided = activeCurrencies?.map(normalizeCode).filter(Boolean);
    const source = provided ?? queriedCurrencies;
    const fallback = [base, foreign].filter(Boolean);
    return [...new Set(source.length > 0 ? source : fallback)];
  }, [activeCurrencies, queriedCurrencies, base, foreign]);

  const availableCurrencies = useMemo(
    () => [
      ...new Set(
        [...companyCurrencies, sourceCurrency, destinationCurrency, base, foreign].filter(Boolean),
      ),
    ],
    [companyCurrencies, sourceCurrency, destinationCurrency, base, foreign],
  );

  const conversionDetails = useMemo(
    () => resolveConversionRateDetails(rates, sourceCurrency, destinationCurrency),
    [rates, sourceCurrency, destinationCurrency],
  );
  const conversionRate = conversionDetails?.rate ?? null;
  const parsedAmount = numericValue(amount);
  const hasAmount = parsedAmount !== null;
  const safeAmount = parsedAmount ?? 0;
  const convertedAmount = hasAmount && conversionRate !== null ? safeAmount * conversionRate : null;
  const sourceDigits = getCurrencyDigits(sourceCurrency);
  const destinationDigits = getCurrencyDigits(destinationCurrency);
  const destinationLocale = getCurrencyLocale(destinationCurrency);
  const outputFormatted =
    convertedAmount === null
      ? ''
      : formatNumber(convertedAmount, destinationDigits, destinationLocale);
  const sourceFormatted = hasAmount ? formatNumber(safeAmount, sourceDigits, SUMMARY_LOCALE) : '';
  const sourceSymbol = getCurrencySymbol(sourceCurrency);
  const sourceRateSymbol = sourceCurrency === 'USD' ? '$' : sourceSymbol;
  const destinationSymbol = getCurrencySymbol(destinationCurrency);

  const summary =
    convertedAmount === null
      ? !hasAmount
        ? 'Ingresa un monto para convertir.'
        : `Sin tasa ${sourceCurrency}→${destinationCurrency} registrada.`
      : `${sourceFormatted} ${sourceCurrency} = ${[destinationSymbol, outputFormatted].filter(Boolean).join(' ')}`;

  const rateSummary =
    conversionRate === null
      ? `Sin tasa ${sourceCurrency}→${destinationCurrency} registrada`
      : `Tasa del sistema: ${formatConversionRate(conversionRate, destinationLocale)} ${[destinationSymbol, sourceRateSymbol].filter(Boolean).join('/') || `${destinationCurrency}/${sourceCurrency}`} · ${formatRateValidity(conversionDetails?.asOf, conversionDetails)}`;

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  useEffect(
    () => () => {
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
    },
    [],
  );

  const swapCurrencies = () => {
    setSourceCurrency(destinationCurrency);
    setDestinationCurrency(sourceCurrency);
    setCopyState('idle');
  };

  const resetCopyState = () => setCopyState('idle');

  const handleCopy = async () => {
    if (convertedAmount === null) return;
    try {
      await copyText(outputFormatted);
      setCopyState('copied');
      toastService.success('Monto copiado', outputFormatted);
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
      copyResetRef.current = window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('error');
      toastService.error(
        'No se pudo copiar',
        'Revisa los permisos del portapapeles e inténtalo nuevamente.',
      );
    }
  };

  return (
    <dialog
      ref={rootRef}
      open
      id="rate-calculator"
      aria-label="Calculadora de Tasas"
      className="absolute bottom-full left-1/2 z-50 m-0 mb-2 w-[460px] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-xl border border-border bg-surface p-3 text-[11px] text-text-primary shadow-[0_18px_48px_rgba(0,0,0,0.28)]"
    >
      <div className="mb-3 flex items-center justify-between gap-3 border-b border-border/70 pb-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-success" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wide text-text-primary">
            Calculadora de Tasas
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar calculadora"
          className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <div className="space-y-3">
        <div className="min-w-0 space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="rate-calculator-source"
                className="block text-[10px] font-medium uppercase tracking-wide text-text-muted"
              >
                Moneda origen
              </label>
              <select
                id="rate-calculator-source"
                aria-label="Moneda origen"
                value={sourceCurrency}
                onChange={(event) => {
                  setSourceCurrency(normalizeCode(event.target.value));
                  resetCopyState();
                }}
                className="h-8 w-full rounded-md border border-border bg-canvas px-2 text-[11px] text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                {availableCurrencies.map((code) => (
                  <option key={code} value={code}>
                    {currencyOptionLabel(code)}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="rate-calculator-amount"
                className="block text-[10px] font-medium uppercase tracking-wide text-text-muted"
              >
                Monto origen
              </label>
              <input
                id="rate-calculator-amount"
                aria-label="Monto origen"
                type="number"
                inputMode="decimal"
                step="any"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  resetCopyState();
                }}
                className="h-8 w-full rounded-md border border-border bg-canvas px-2 font-mono text-[11px] tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              />
            </div>
          </div>
          <p
            className="truncate font-mono text-[10px] tabular-nums text-text-secondary"
            title={hasAmount ? sourcePreview(safeAmount, sourceCurrency) : undefined}
          >
            {sourcePreview(hasAmount ? safeAmount : 0, sourceCurrency)}
          </p>
        </div>

        <div className="relative flex items-center">
          <hr className="w-full border-t border-border" />
          <button
            type="button"
            onClick={swapCurrencies}
            aria-label="Intercambiar monedas"
            title="Invertir moneda de origen y destino"
            className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-text-secondary shadow-sm transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            <span aria-hidden="true" className="text-sm">
              ⇅
            </span>
          </button>
        </div>

        <div className="min-w-0 space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="rate-calculator-destination"
                className="block text-[10px] font-medium uppercase tracking-wide text-text-muted"
              >
                Moneda destino
              </label>
              <select
                id="rate-calculator-destination"
                aria-label="Moneda destino"
                value={destinationCurrency}
                onChange={(event) => {
                  setDestinationCurrency(normalizeCode(event.target.value));
                  resetCopyState();
                }}
                className="h-8 w-full rounded-md border border-border bg-canvas px-2 text-[11px] text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                {availableCurrencies.map((code) => (
                  <option key={code} value={code}>
                    {currencyOptionLabel(code)}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="rate-calculator-output"
                className="block text-[10px] font-medium uppercase tracking-wide text-text-muted"
              >
                Monto convertido
              </label>
              <input
                id="rate-calculator-output"
                aria-label="Monto convertido"
                type="text"
                readOnly
                value={outputFormatted}
                placeholder="Sin tasa"
                className="h-8 w-full rounded-md border border-border bg-surface-hover px-2 font-mono text-[11px] tabular-nums text-text-primary"
              />
            </div>
          </div>
          <p className="truncate font-mono text-[10px] tabular-nums text-text-secondary">
            {destinationCurrency}
            {destinationSymbol ? ` · ${destinationSymbol}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-medium uppercase tracking-wide text-text-muted">
            Monedas activas
          </span>
          {companyCurrencies.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                setSourceCurrency(code);
                resetCopyState();
              }}
              aria-pressed={sourceCurrency === code}
              className={`rounded-md border px-1.5 py-1 font-mono text-[10px] transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${sourceCurrency === code ? 'border-accent/60 bg-accent/10 text-accent' : 'border-border bg-canvas text-text-secondary hover:bg-surface-hover'}`}
            >
              {code}
            </button>
          ))}
        </div>

        <hr className="border-t border-border/70" />

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {QUICK_AMOUNTS.map((quickAmount) => (
            <button
              key={quickAmount}
              type="button"
              onClick={() => {
                setAmount(String(quickAmount));
                resetCopyState();
              }}
              className="rounded-md border border-border bg-canvas px-2 py-1 font-mono text-[10px] tabular-nums text-text-secondary transition hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              {[getCurrencySymbol(sourceCurrency), quickAmount].filter(Boolean).join(' ')}
            </button>
          ))}
        </div>

        <div
          className="rounded-lg border border-success/30 bg-success/10 p-3 text-center"
          aria-live="polite"
        >
          <p className="font-mono text-base font-semibold tabular-nums text-text-primary">
            {summary}
          </p>
          <p className="mt-1 text-[10px] text-text-secondary">{rateSummary}</p>
          <button
            type="button"
            onClick={handleCopy}
            disabled={convertedAmount === null}
            className="mx-auto mt-3 inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-surface-hover px-4 text-[11px] font-medium text-text-primary transition hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {copyState === 'copied'
              ? 'Copiado'
              : copyState === 'error'
                ? 'No se pudo copiar'
                : 'Copiar monto'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
