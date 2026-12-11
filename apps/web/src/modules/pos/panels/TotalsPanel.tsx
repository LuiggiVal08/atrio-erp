import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

import { BaseAmount } from '../components/BaseAmount';
import { formatMoney } from '../lib/format';
import { ivaLabel, usePosStore, usePosTotals } from '../store/pos-store';

export function TotalsPanel() {
  const baseCurrency = useBaseCurrency();
  const pricing = usePricingCurrency().data;
  const currency = pricing?.currency ?? baseCurrency;
  const cart = usePosStore((s) => s.cart);
  const { subtotal, taxTotal, total, baseSubtotal, baseTaxTotal, baseTotal } = usePosTotals();

  if (cart.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Totales"
      className="border-t border-featured-border bg-featured px-4 py-3"
    >
      <div className="w-full space-y-1">
        <div className="flex items-center justify-between text-sm text-text-secondary">
          <span>Subtotal</span>
          <span className="flex flex-col items-end">
            <span className="tabular-nums text-text-primary">
              {formatMoney(subtotal, currency)}
            </span>
            <BaseAmount amount={baseSubtotal} />
          </span>
        </div>
        <div className="flex items-center justify-between text-sm text-text-secondary">
          <span>{ivaLabel(cart)}</span>
          <span className="flex flex-col items-end">
            <span className="tabular-nums text-text-primary">
              {formatMoney(taxTotal, currency)}
            </span>
            <BaseAmount amount={baseTaxTotal} />
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-1 text-base font-bold text-text-primary">
          <span>Total</span>
          <span className="flex flex-col items-end">
            <span className="tabular-nums">{formatMoney(total, currency)}</span>
            <BaseAmount amount={baseTotal} />
          </span>
        </div>
      </div>
    </div>
  );
}
