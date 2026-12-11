import { Calculator, ChevronUp, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { toastService } from '@/core/services/toast-service';
import { useTenantStore } from '@/core/tenant/store';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { usePosStore } from '@/modules/pos/store/pos-store';
import { useTenant } from '@/modules/settings/hooks/useTenant';
import {
  LEGACY_VES_CODES,
  getCurrencyLocale,
  getCurrencySymbol,
  normalizeCurrency,
} from '@/shared/lib/currency';
import { getRateTimestamp } from '@/shared/lib/currency-conversion';
import { formatNumber } from '@/shared/lib/format';

import { useNetworkLatency } from '../hooks/useNetworkLatency';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSyncStatus, type SyncStatus } from '../hooks/useSyncStatus';
import { RateCalculator } from './RateCalculator';

function useClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return time;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function localDateKey(value: Date): string {
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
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

export function formatRateUpdatedAt(value?: string | null, now = new Date()): string {
  if (!value) return 'Sin actualización';
  const parsed = parseRateDate(value);
  if (!parsed) return 'Sin actualización';

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const rawDateKey = value.slice(0, 10);
  const today = localDateKey(now);
  const utcToday = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const isToday =
    rawDateKey === today ||
    rawDateKey === utcToday ||
    isSameLocalDay(parsed, now) ||
    isSameUtcDay(parsed, now);
  const dayLabel = isToday
    ? 'hoy'
    : parsed.toLocaleDateString('es-VE', { day: '2-digit', month: 'short', year: 'numeric' });

  if (dateOnly) return `Actualizado ${dayLabel}`;
  const time = parsed.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `Actualizado ${dayLabel}, ${time}`;
}

function syncLabel(status: SyncStatus, pendingCount: number, isOnline: boolean): string {
  if (status === 'checking') return 'Verificando…';
  if (status === 'pending') return `En cola: ${pendingCount}`;
  if (status === 'offline') return pendingCount > 0 ? `En cola: ${pendingCount}` : 'Sin conexión';
  if (status === 'unavailable') return 'Sin verificar';
  if (!isOnline) return 'Sin conexión';
  return 'Sincronizado';
}

export function StatusBar() {
  const isOnline = useOnlineStatus();
  const time = useClock();
  const latencyMs = useNetworkLatency(isOnline);
  const sync = useSyncStatus(isOnline);
  const [rateCalculatorOpen, setRateCalculatorOpen] = useState(false);
  const closeRateCalculator = useCallback(() => setRateCalculatorOpen(false), []);

  const tenantId = useTenantStore((state) => state.activeTenantId);
  const { data: tenant } = useTenant(tenantId);
  const settings = tenant?.settings;
  const foreignCurrency =
    typeof settings?.foreignCurrency === 'string'
      ? normalizeCurrency(settings.foreignCurrency, 'USD')
      : 'USD';
  const baseCurrency = normalizeCurrency(tenant?.baseCurrency);
  const { data: rates = [], isLoading } = useCurrencyRates();
  const baseCurrencyCodes = LEGACY_VES_CODES.includes(
    baseCurrency as (typeof LEGACY_VES_CODES)[number],
  )
    ? new Set<string>(LEGACY_VES_CODES)
    : new Set([baseCurrency]);
  const matchingRates = rates.filter(
    (item) =>
      normalizeCurrency(item.fromCurrency, '') === foreignCurrency &&
      baseCurrencyCodes.has(normalizeCurrency(item.toCurrency, '')),
  );
  const latestRate = matchingRates.reduce<(typeof matchingRates)[number] | undefined>(
    (latest, current) =>
      !latest || getRateTimestamp(current.date) > getRateTimestamp(latest.date) ? current : latest,
    undefined,
  );
  const rateNumber = latestRate ? Number(latestRate.rate) : 0;
  const formattedRate =
    latestRate && Number.isFinite(rateNumber)
      ? formatNumber(rateNumber, 2, getCurrencyLocale(baseCurrency))
      : null;
  const sourceSymbol = getCurrencySymbol(foreignCurrency);
  const destinationSymbol = getCurrencySymbol(baseCurrency);
  const rateLabel = isLoading
    ? 'Cargando tasa…'
    : formattedRate
      ? `1 ${sourceSymbol} = ${formattedRate} ${destinationSymbol}`.replace(/\s+/g, ' ')
      : `Sin tasa ${sourceSymbol} registrada`;

  const session = usePosStore((state) => state.session);
  const activeSession = session?.status === 'OPEN' ? session : null;
  const { data: registers = [] } = useCashRegisters();
  const activeRegister = registers.find(
    (register) => register.id === activeSession?.cashRegisterId,
  );
  const shiftCode =
    activeRegister?.code?.trim() ||
    activeSession?.cashRegisterName?.trim() ||
    activeSession?.id ||
    '';
  const shiftLabel = activeSession
    ? `Turno activo: ${shiftCode || 'Sesión abierta'}`
    : 'Sin turno activo';
  const currentTime = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <footer className="relative mx-1 mb-1 flex h-7 shrink-0 items-center justify-between gap-3 overflow-visible rounded-2xl border border-border/70 bg-overlay/85 px-3 text-[11px] shadow-[0_8px_24px_rgba(0,0,0,0.12)] backdrop-blur-xl">
      <span className="absolute left-3 top-0 h-px w-16 rounded-full bg-accent/40" />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${isOnline ? 'bg-success' : 'bg-error'}`}
        />
        <span className="shrink-0 text-text-secondary">
          {isOnline ? 'Conectado' : 'Sin conexión'}
        </span>
        <span
          className="inline-flex shrink-0 items-center rounded-md bg-success/10 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-success"
          title="Latencia de red"
        >
          {latencyMs === null ? 'Sin datos' : `${latencyMs} ms`}
        </span>
        <span
          className="inline-flex min-w-0 items-center gap-1.5 text-text-secondary"
          title={syncLabel(sync.status, sync.pendingCount, isOnline)}
        >
          <RefreshCw
            className={`h-3 w-3 shrink-0 ${sync.status === 'synced' ? 'text-success' : sync.status === 'pending' || sync.status === 'checking' ? 'text-warning motion-safe:animate-spin' : 'text-text-muted'}`}
            aria-hidden="true"
          />
          <span className="truncate">{syncLabel(sync.status, sync.pendingCount, isOnline)}</span>
        </span>
        {sync.incompleteCount > 0 && (
          <button
            type="button"
            aria-label="Descartar pendientes incompletos"
            title="Descartar pendientes incompletos"
            onClick={() => {
              toastService.confirm({
                title: '¿Descartar pendientes incompletos?',
                description:
                  'Solo se eliminarán pendientes no sincronizados sin checkout reproducible. Las ventas con checkout completo no se eliminarán. Cierra o cancela este aviso para no eliminar nada. Pulsa Escape para cancelar.',
                confirmLabel: 'Descartar',
                onConfirm: () => sync.discardIncomplete(),
              });
            }}
            className="shrink-0 rounded-md px-1 text-[11px] text-text-muted transition hover:bg-surface-hover hover:text-error focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            ×
          </button>
        )}
      </div>

      <div className="relative flex shrink-0 items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setRateCalculatorOpen((value) => !value)}
          aria-expanded={rateCalculatorOpen}
          aria-haspopup="dialog"
          aria-controls={rateCalculatorOpen ? 'rate-calculator' : undefined}
          className="inline-flex max-w-[340px] items-center gap-1.5 rounded-md px-2 py-1 text-center transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          title="Abrir calculadora de tasas"
        >
          <Calculator className="h-3.5 w-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
          <span className="truncate font-semibold tabular-nums text-text-primary">{rateLabel}</span>
          <ChevronUp
            className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${rateCalculatorOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {latestRate && (
          <span className="truncate text-[10px] text-text-muted">
            {formatRateUpdatedAt(latestRate.date, time)}
          </span>
        )}
        {rateCalculatorOpen && (
          <RateCalculator
            rates={rates}
            baseCurrency={baseCurrency}
            foreignCurrency={foreignCurrency}
            onClose={closeRateCalculator}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
        <span
          className={`inline-flex min-w-0 items-center gap-1.5 ${activeSession ? 'text-text-secondary' : 'text-text-muted'}`}
        >
          <span
            className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${activeSession ? 'bg-success' : 'bg-border'}`}
          />
          <span className="truncate" title={shiftLabel}>
            {shiftLabel}
          </span>
        </span>
        <span
          className="shrink-0 font-mono text-[10px] tabular-nums text-text-primary"
          aria-label="Hora actual"
        >
          {currentTime}
        </span>
      </div>
    </footer>
  );
}
