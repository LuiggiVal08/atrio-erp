import { CheckCircle2, Printer } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';

import { ThermalReceipt } from '../components/ThermalReceipt';
import { OrderSummaryPanel } from '../panels/OrderSummaryPanel';
import { usePosStore } from '../store/pos-store';

export function ReceiptView() {
  const navigate = useNavigate();
  const lastSale = usePosStore((s) => s.lastSale);
  const resetSale = usePosStore((s) => s.resetSale);

  if (!lastSale) return <Navigate to="/pos" replace />;

  const handleNewSale = () => {
    resetSale();
    navigate('/pos');
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="flex min-h-0 flex-1 gap-4 p-4">
        <OrderSummaryPanel />

        <section className="flex min-h-0 w-2/5 flex-col items-center overflow-y-auto rounded-xl border border-border bg-surface px-8 py-6 shadow-sm">
          <div className="flex justify-center text-success">
            <CheckCircle2 className="h-12 w-12" aria-hidden />
          </div>
          <h1 className="mb-4 mt-2 text-xl font-bold text-text-primary">¡Venta completada!</h1>

          <ThermalReceipt sale={lastSale} />

          {lastSale.offline && (
            <p className="mt-4 rounded-lg bg-warning/15 px-3 py-2 text-center text-xs text-warning">
              Sin conexión: la venta quedó en cola y se sincronizará al recuperar la red.
            </p>
          )}

          <button
            onClick={() => window.print()}
            className="mt-6 inline-flex w-full max-w-[80mm] items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Printer className="h-4 w-4" aria-hidden /> Imprimir ticket 80 mm
          </button>

          <button
            onClick={handleNewSale}
            className="mt-3 w-full max-w-[80mm] rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Nueva venta
          </button>
        </section>
      </div>
    </div>
  );
}
