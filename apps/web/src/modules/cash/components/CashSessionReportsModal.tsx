import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, FileText } from 'lucide-react';
import { Modal } from '@/core/components/Modal';
import { ReadErrorAlert } from '@/core/components/ReadErrorAlert';
import { Skeleton } from '@/core/components/Skeleton';
import { formatMoney } from '@/shared/lib/format';
import {
  useCashSessionReports,
  useExportCashReport,
  type CashSessionReport,
} from '@/modules/cash/hooks/useCashSession';

interface CashSessionReportsModalProps {
  open: boolean;
  onClose: () => void;
  sessionId: string | null;
  title?: string;
}

export function CashSessionReportsModal({
  open,
  onClose,
  sessionId,
  title = 'Reportes de la sesión',
}: CashSessionReportsModalProps) {
  const navigate = useNavigate();
  const { data: reports = [], isPending, isError, error, refetch, isFetching } =
    useCashSessionReports(sessionId ?? undefined);
  const exportReport = useExportCashReport();
  const [exportError, setExportError] = useState('');

  const sorted = [...reports].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const handleExport = (reportId: string) => {
    setExportError('');
    exportReport.mutate(reportId, {
      onError: () => setExportError('No se pudo exportar el reporte.'),
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <div className="grid gap-3">
        {isPending && (
          <div className="grid gap-2">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} height={72} />
            ))}
          </div>
        )}

        {isError && (
          <ReadErrorAlert
            error={error}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        )}

        {!isPending && !isError && sorted.length === 0 && (
          <p className="py-8 text-center text-sm text-text-secondary">
            No hay reportes X/Z para esta sesión.
          </p>
        )}

        {!isPending &&
          !isError &&
          sorted.map((report) => (
            <ReportRow
              key={report.id}
              report={report}
              exporting={exportReport.isPending}
              onView={() => {
                onClose();
                navigate(`/cash/reports/${report.id}`);
              }}
              onExport={() => handleExport(report.id)}
            />
          ))}

        {exportError && (
          <p role="alert" className="text-xs text-error">
            {exportError}
          </p>
        )}
      </div>
    </Modal>
  );
}

function ReportRow({
  report,
  exporting,
  onView,
  onExport,
}: {
  report: CashSessionReport;
  exporting: boolean;
  onView: () => void;
  onExport: () => void;
}) {
  const snapshot = report.snapshot;
  const expectedRevealed = snapshot?.expectedRevealed !== false;
  const isZ = report.type === 'Z';

  return (
    <div className="rounded-lg border border-border bg-bg p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                isZ ? 'bg-accent/15 text-accent' : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {report.type}
            </span>
            <span className="truncate text-sm font-medium text-text-primary">
              {report.number ?? 'Corte X (sin número)'}
            </span>
          </div>
          <p className="mt-1 text-xs text-text-secondary">
            {new Date(report.createdAt).toLocaleString()} · {report.baseCurrency}
          </p>
        </div>

        <div className="text-right text-xs text-text-secondary">
          <p>
            Esperado:{' '}
            <span className="font-medium tabular-nums text-text-primary">
              {expectedRevealed ? formatMoney(report.expectedBase, report.baseCurrency) : 'Oculto'}
            </span>
          </p>
          <p className="mt-0.5">
            Contado:{' '}
            <span className="font-medium tabular-nums text-text-primary">
              {formatMoney(report.countedBase, report.baseCurrency)}
            </span>
          </p>
          {expectedRevealed && (
            <p
              className={`mt-0.5 ${
                report.differenceBase === 0 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              Diferencia{' '}
              <span className="font-medium tabular-nums">
                {report.differenceBase >= 0 ? '+' : ''}
                {formatMoney(report.differenceBase, report.baseCurrency)}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onView}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
        >
          <FileText size={14} aria-hidden="true" />
          Ver
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent disabled:opacity-50"
        >
          <Download size={14} aria-hidden="true" />
          CSV
        </button>
      </div>
    </div>
  );
}
