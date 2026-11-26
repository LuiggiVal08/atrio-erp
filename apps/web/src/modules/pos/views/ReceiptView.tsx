import { Navigate, useNavigate } from 'react-router-dom';
import { CheckCircle2, Printer } from 'lucide-react';
import { usePosStore } from '../store/pos-store';
import { BaseAmount } from '../components/BaseAmount';
import { formatMoney } from '../lib/format';
import { OrderSummaryPanel } from '../panels/OrderSummaryPanel';

export function ReceiptView() {
  const navigate = useNavigate();
  const lastSale = usePosStore((s) => s.lastSale);
  const resetSale = usePosStore((s) => s.resetSale);

  if (!lastSale) return <Navigate to="/pos" replace />;

  const currency = lastSale.currency;
  const date = new Date(lastSale.date).toLocaleString('es-VE', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const handleNewSale = () => {
    resetSale();
    navigate('/pos');
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="flex min-h-0 flex-1 gap-4 p-4">
        <OrderSummaryPanel />

        <section className="flex min-h-0 w-2/5 flex-col items-center justify-center overflow-y-auto rounded-xl border border-border bg-surface px-8 py-6 shadow-sm">
          <div className="mb-3 flex justify-center text-success">
            <CheckCircle2 className="h-14 w-14" aria-hidden />
          </div>
          <h1 className="mb-5 text-xl font-bold text-text-primary">¡Venta completada!</h1>

          <div className="w-full max-w-sm rounded-xl bg-surface-hover p-4">
            <div className="flex justify-between gap-4 text-xs text-text-secondary">
              <div>
                <p className="uppercase tracking-wider text-text-muted">Fecha</p>
                <p className="mt-0.5 font-medium text-text-primary">{date}</p>
              </div>
              <div className="text-right">
                <p className="uppercase tracking-wider text-text-muted">Pedido #</p>
                <p className="mt-0.5 font-medium text-text-primary">
                  {lastSale.orderId || lastSale.documentId || '—'}
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-border pt-3 text-center">
              <p className="text-xs uppercase tracking-wider text-text-muted">
                {lastSale.surchargeTotal > 0 ? 'Total pagado' : 'Total'}
              </p>
              <p className="text-2xl font-bold tabular-nums text-accent">{formatMoney(lastSale.total, currency)}</p>
              <BaseAmount
                amount={lastSale.baseTotal}
                currency={lastSale.currency}
                baseCurrency={lastSale.baseCurrency}
              />
              {lastSale.surchargeTotal > 0 && (
                <p className="mt-1 text-xs text-text-secondary">
                  Incluye recargo: <span className="tabular-nums">{formatMoney(lastSale.surchargeTotal, currency)}</span>
                  <BaseAmount
                    amount={lastSale.baseSurchargeTotal}
                    currency={lastSale.currency}
                    baseCurrency={lastSale.baseCurrency}
                  />
                </p>
              )}
              {lastSale.change > 0 && (
                <p className="mt-1 text-sm text-text-secondary">
                  Cambio: <span className="font-medium text-text-primary">{formatMoney(lastSale.change, currency)}</span>
                  <BaseAmount
                    amount={lastSale.baseChange}
                    currency={lastSale.changeCurrency}
                    baseCurrency={lastSale.baseCurrency}
                  />
                </p>
              )}
            </div>
          </div>

          {lastSale.offline && (
            <p className="mt-4 rounded-lg bg-warning/15 px-3 py-2 text-center text-xs text-warning">
              Sin conexión: la venta quedó en cola y se sincronizará al recuperar la red.
            </p>
          )}

          <button
            onClick={() => window.print()}
            className="mt-6 inline-flex w-full max-w-sm items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-surface-hover"
          >
            <Printer className="h-4 w-4" /> Imprimir ticket
          </button>

          <button
            onClick={handleNewSale}
            className="mt-3 w-full max-w-sm rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Nueva venta
          </button>
        </section>
      </div>
    </div>
  );
}
