import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { usePosStore } from '../store/pos-store';
import { useConfirmPayment } from '../hooks/useConfirmPayment';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { normalizeCurrency } from '@/shared/lib/currency';
import { OrderSummaryPanel } from '../panels/OrderSummaryPanel';
import { CustomerPanel } from '../panels/CustomerPanel';
import { PaymentForm } from '../panels/PaymentForm';

export function PaymentView() {
  const navigate = useNavigate();
  const cart = usePosStore((s) => s.cart);
  const error = usePosStore((s) => s.payment.error);
  const paymentStatus = usePosStore((s) => s.payment.status);
  const customerSearchOpen = usePosStore((s) => s.ui.customerSearchOpen);
  const resetPayment = usePosStore((s) => s.resetPayment);
  const { confirm, isProcessing } = useConfirmPayment();
  const customerRef = useRef<HTMLInputElement>(null);
  const { data: rates = [] } = useCurrencyRates();
  const baseCurrency = useBaseCurrency();

  const rateLabel = useMemo(() => {
    const base = normalizeCurrency(baseCurrency);
    const match = rates.find(
      (rate) =>
        Number(rate.rate) > 0 &&
        normalizeCurrency(rate.fromCurrency) === 'USD' &&
        normalizeCurrency(rate.toCurrency) === base,
    );
    return match ? Number(match.rate).toFixed(2) : null;
  }, [rates, baseCurrency]);

  useEffect(() => {
    resetPayment();
  }, [resetPayment]);

  useEffect(() => {
    if (customerSearchOpen) customerRef.current?.focus();
  }, [customerSearchOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const state = usePosStore.getState();

      if (event.key === 'F4') {
        event.preventDefault();
        state.setCustomerSearchOpen(!state.ui.customerSearchOpen);
        if (state.ui.customerSearchOpen) state.setCustomerSearchQuery('');
        return;
      }

      if (event.key === 'Escape') {
        if (state.ui.customerSearchOpen) {
          state.setCustomerSearchOpen(false);
          state.setCustomerSearchQuery('');
          return;
        }
        if (paymentStatus !== 'PROCESSING') navigate('/pos');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, paymentStatus]);

  if (cart.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas">
        <button
          onClick={() => navigate('/pos')}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white"
        >
          Volver a la venta
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/pos')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" /> Volver al carrito
          </button>
          <h1 className="text-base font-semibold text-text-primary">Pago</h1>
        </div>
        <div className="flex items-center gap-4">
          {rateLabel && (
            <span className="rounded-full border border-border px-3 py-1 text-xs tabular-nums text-text-secondary">
              Tasa (bs/$): {rateLabel}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="mx-4 mt-3 rounded-lg bg-error/10 px-4 py-2 text-sm text-error">
          {error}
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-4 p-4">
        <OrderSummaryPanel />
        <section className="flex min-h-0 w-1/2 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          <header className="border-b border-border px-6 py-4">
            <h2 className="text-base font-semibold text-text-primary">Método de pago</h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Puedes dividir el pago en varios métodos. Solo el efectivo genera vuelto.
            </p>
            <div className="mt-3">
              <CustomerPanel ref={customerRef} variant="field" />
            </div>
          </header>
          <PaymentForm
            onConfirm={(allocations, change, changeCurrency, baseAmounts) => {
              void confirm(allocations, change, changeCurrency, baseAmounts);
            }}
            onCancel={() => navigate('/pos')}
            isProcessing={isProcessing}
          />
        </section>
      </div>
    </div>
  );
}
