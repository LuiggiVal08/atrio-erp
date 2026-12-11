import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

import { BaseAmount } from '../components/BaseAmount';
import { formatMoney } from '../lib/format';
import { ivaLabel, usePosStore, usePosTotals } from '../store/pos-store';

interface Props {
  title?: string;
}

export function OrderSummaryPanel({ title = 'Resumen del pedido' }: Props) {
  const baseCurrency = useBaseCurrency();
  const pricing = usePricingCurrency().data;
  const currency = pricing?.currency ?? baseCurrency;
  const cart = usePosStore((s) => s.cart);
  const customer = usePosStore((s) => s.customer);
  const surcharge = usePosStore((s) => s.paymentContext.surcharge);
  const transactionTax = usePosStore((s) => s.paymentContext.transactionTax ?? 0);
  const { subtotal, taxTotal, total, baseSubtotal, baseTaxTotal, baseTotal } = usePosTotals();
  const referenceRate = cart.find((line) => line.catalogRate)?.catalogRate ?? 1;
  const baseSurcharge = surcharge;
  const baseTransactionTax = transactionTax;
  const surchargeReference = referenceRate > 0 ? surcharge / referenceRate : surcharge;
  const transactionTaxReference =
    referenceRate > 0 ? transactionTax / referenceRate : transactionTax;
  const grandTotal = total + surchargeReference + transactionTaxReference;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <header className="border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        <p className="mt-0.5 text-xs text-text-secondary">
          Pedido actual · {cart.length} {cart.length === 1 ? 'artículo' : 'artículos'}
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        <div className="mb-4 text-xs text-text-secondary">
          Cliente:{' '}
          <span className="font-medium text-text-primary">
            {customer ? `${customer.name} (${customer.taxId})` : 'Sin cliente'}
          </span>
        </div>

        {cart.length === 0 ? (
          <p className="text-sm text-text-muted">El carrito está vacío.</p>
        ) : (
          <ul className="divide-y divide-border">
            {cart.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary">
                    {line.quantity.toFixed(2)} Und. {line.name}
                  </p>
                  <p className="text-xs text-text-muted">{line.sku}</p>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-text-secondary">
                  {formatMoney(line.subtotal, currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="border-t border-border bg-surface-hover px-6 py-4">
        <div className="w-full space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-4 text-text-secondary">
            <span>Subtotal</span>
            <span className="flex flex-col items-end">
              <span className="tabular-nums text-text-primary">
                {formatMoney(subtotal, currency)}
              </span>
              <BaseAmount amount={baseSubtotal} />
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-text-secondary">
            <span>{ivaLabel(cart)}</span>
            <span className="flex flex-col items-end">
              <span className="tabular-nums text-text-primary">
                {formatMoney(taxTotal, currency)}
              </span>
              <BaseAmount amount={baseTaxTotal} />
            </span>
          </div>
          {surcharge > 0 && (
            <div className="flex items-center justify-between gap-4 text-text-secondary">
              <span>Recargo método de pago</span>
              <span className="flex flex-col items-end">
                <span className="tabular-nums text-text-primary">
                  {formatMoney(surchargeReference, currency)}
                </span>
                <BaseAmount amount={baseSurcharge} />
              </span>
            </div>
          )}
          {transactionTax > 0 && (
            <div className="flex items-center justify-between gap-4 text-text-secondary">
              <span>IGTF</span>
              <span className="flex flex-col items-end">
                <span className="tabular-nums text-text-primary">
                  {formatMoney(transactionTaxReference, currency)}
                </span>
                <BaseAmount amount={baseTransactionTax} />
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 border-t border-border pt-2">
            <span className="font-semibold text-text-primary">
              {surcharge > 0 || transactionTax > 0 ? 'Total a pagar' : 'Total'}
            </span>
            <span className="flex flex-col items-end">
              <span className="text-right text-xl font-bold tabular-nums text-accent">
                {formatMoney(grandTotal, currency)}
              </span>
              <BaseAmount amount={baseTotal + baseSurcharge + baseTransactionTax} />
            </span>
          </div>
        </div>
      </footer>
    </section>
  );
}
