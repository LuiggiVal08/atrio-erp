import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';

import { formatMoney } from '@/shared/lib/format';

import {
  useCashReport,
  useExportCashReport,
  type CashSessionReport,
} from '../hooks/useCashSession';

function currencyList(report: CashSessionReport): string[] {
  const snapshot = report.snapshot;
  const values = new Set<string>([
    ...Object.keys(snapshot.expectedByCurrency ?? {}),
    ...Object.keys(snapshot.countedByCurrency ?? {}),
    ...Object.keys(snapshot.differenceByCurrency ?? {}),
    ...Object.keys(snapshot.openingByCurrency ?? {}),
  ]);
  return [...values].sort((a, b) => a.localeCompare(b));
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('es-VE');
}

function CashReportDocument({ report }: { report: CashSessionReport }) {
  const snapshot = report.snapshot;
  const currencies = currencyList(report);
  const title = report.type === 'Z' ? 'Reporte Z — Cierre de caja' : 'Reporte X — Corte parcial';
  const digital = snapshot.digital ?? [];

  return (
    <article className="mx-auto w-full max-w-3xl rounded-xl border border-border bg-surface p-6 text-sm text-text-primary">
      <header className="border-b border-border pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold">{title}</h1>
            <p className="mt-1 text-xs text-text-secondary">
              {snapshot.register?.name ?? 'Caja'} ·{' '}
              {snapshot.register?.code ?? snapshot.register?.id}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-text-secondary">Número</p>
            <p className="font-mono text-sm font-semibold">{report.number ?? '—'}</p>
          </div>
        </div>
      </header>

      <section className="grid gap-3 border-b border-border py-4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Cajero</p>
          <p className="font-medium">{snapshot.user?.name ?? '—'}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Moneda base</p>
          <p className="font-medium">{report.baseCurrency}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Apertura</p>
          <p className="font-medium">{formatDate(snapshot.openedAt)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Cierre</p>
          <p className="font-medium">{formatDate(snapshot.closedAt)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Generado</p>
          <p className="font-medium">{formatDate(snapshot.generatedAt)}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wide text-text-secondary">Cierre ciego</p>
          <p className="font-medium">{snapshot.blindClose ? 'Sí' : 'No'}</p>
        </div>
      </section>

      {!snapshot.expectedRevealed && (
        <p className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Corte ciego: el efectivo esperado y la diferencia se revelan al registrar el conteo del
          turno.
        </p>
      )}

      <section className="py-4">
        <h2 className="mb-2 text-sm font-semibold">Efectivo por moneda</h2>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-text-secondary">
              <th className="py-2">Moneda</th>
              <th className="py-2 text-right">Esperado</th>
              <th className="py-2 text-right">Contado</th>
              <th className="py-2 text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {currencies.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-text-secondary">
                  Sin movimientos de efectivo.
                </td>
              </tr>
            )}
            {currencies.map((currency) => {
              const expected = snapshot.expectedByCurrency?.[currency] ?? 0;
              const counted = snapshot.countedByCurrency?.[currency] ?? 0;
              const difference = snapshot.differenceByCurrency?.[currency] ?? 0;
              return (
                <tr key={currency} className="border-b border-border/60">
                  <td className="py-1.5 font-semibold">{currency}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {snapshot.expectedRevealed ? formatMoney(expected, currency) : '••••'}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatMoney(counted, currency)}
                  </td>
                  <td
                    className={`py-1.5 text-right tabular-nums ${
                      snapshot.expectedRevealed && Math.abs(difference) > snapshot.tolerance
                        ? 'font-semibold text-error'
                        : ''
                    }`}
                  >
                    {snapshot.expectedRevealed ? formatMoney(difference, currency) : '••••'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {digital.length > 0 && (
        <section className="border-t border-border py-4">
          <h2 className="mb-2 text-sm font-semibold">Cobros digitales</h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-text-secondary">
                <th className="py-2">Destino</th>
                <th className="py-2">Método</th>
                <th className="py-2 text-right">Recibido</th>
                <th className="py-2 text-right">Pagado</th>
              </tr>
            </thead>
            <tbody>
              {digital.map((line) => (
                <tr key={line.id} className="border-b border-border/60">
                  <td className="py-1.5">{line.destinationName}</td>
                  <td className="py-1.5">{line.method}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatMoney(line.received, line.currency)}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatMoney(line.paid, line.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="border-t border-border pt-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">
              Esperado (base)
            </p>
            <p className="font-semibold tabular-nums">
              {formatMoney(snapshot.expectedBase, report.baseCurrency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">
              Contado (base)
            </p>
            <p className="font-semibold tabular-nums">
              {formatMoney(snapshot.countedBase, report.baseCurrency)}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-text-secondary">
              Diferencia (base)
            </p>
            <p
              className={`font-semibold tabular-nums ${
                Math.abs(snapshot.differenceBase) > snapshot.tolerance
                  ? 'text-error'
                  : 'text-success'
              }`}
            >
              {formatMoney(snapshot.differenceBase, report.baseCurrency)}
            </p>
          </div>
        </div>
        {(snapshot.justificationNote || snapshot.closingNote) && (
          <p className="mt-3 rounded-lg border border-border bg-canvas/40 p-3 text-xs">
            <span className="font-semibold">Justificación: </span>
            {snapshot.justificationNote ?? snapshot.closingNote}
          </p>
        )}
        {snapshot.requiresApproval && (
          <p className="mt-2 text-xs font-semibold text-warning">
            Este corte requiere aprobación por diferencia fuera de tolerancia.
          </p>
        )}
      </section>

      <footer className="mt-6 border-t border-border pt-3 text-[10px] text-text-secondary">
        Atrio ERP · {title} · {report.baseCurrency} · {formatDate(snapshot.generatedAt)}
      </footer>
    </article>
  );
}

export function CashReportView() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const reportQuery = useCashReport(reportId);
  const exportCsv = useExportCashReport();

  if (reportQuery.isPending) {
    return <div className="p-6 text-sm text-text-secondary">Cargando reporte…</div>;
  }
  if (reportQuery.isError || !reportQuery.data) {
    return <div className="p-6 text-sm text-error">No se pudo cargar el reporte.</div>;
  }

  const report = reportQuery.data;

  return (
    <div className="h-full overflow-auto p-6">
      <div className="mx-auto mb-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 print:hidden">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Volver
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportCsv.mutate(report.id)}
            disabled={exportCsv.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden /> Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover"
          >
            <Printer className="h-4 w-4" aria-hidden /> Imprimir
          </button>
        </div>
      </div>

      <CashReportDocument report={report} />
      <div className="print-sheet">
        <CashReportDocument report={report} />
      </div>
    </div>
  );
}
