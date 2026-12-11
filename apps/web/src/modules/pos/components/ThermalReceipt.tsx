import { formatMoney } from '../lib/format';
import type { LastSale } from '../store/pos-store';

interface Props {
  sale: LastSale;
}

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

export function ThermalReceipt({ sale }: Props) {
  const document = sale.documentId || sale.orderId || '—';
  const date = new Date(sale.date).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const money = (value: number) => formatMoney(value, sale.baseCurrency);
  const taxRates = [
    ...new Set(sale.items.map((item) => item.taxRate).filter((rate) => rate > 0)),
  ].sort((a, b) => b - a);

  return (
    <article className="thermal-ticket mx-auto w-full max-w-[80mm] bg-white p-4 font-mono text-[11px] leading-[1.35] text-black">
      <header className="text-center">
        {sale.tenantName && <p className="text-sm font-bold uppercase">{sale.tenantName}</p>}
        {sale.branchName && <p>{sale.branchName}</p>}
        <p className="mt-2 font-semibold">TICKET DE FACTURA</p>
        <p>{document}</p>
      </header>

      <div className="my-2 border-t border-dashed border-black/40" />

      <div className="space-y-0.5">
        <ReceiptRow label="Fecha" value={date} />
        {sale.cashierName && <ReceiptRow label="Cajero" value={sale.cashierName} />}
        {sale.cashRegisterName && <ReceiptRow label="Caja" value={sale.cashRegisterName} />}
        {sale.customerName && <ReceiptRow label="Cliente" value={sale.customerName} />}
        {sale.customerTaxId && <ReceiptRow label="RIF/CI" value={sale.customerTaxId} />}
      </div>

      <div className="my-2 border-t border-dashed border-black/40" />

      <section>
        <h2 className="mb-1 font-bold">Productos</h2>
        {sale.items.map((item) => (
          <div key={`${item.sku}-${item.name}`} className="mb-2 break-inside-avoid">
            <p className="font-semibold">{item.name}</p>
            {item.sku && <p className="text-[10px]">SKU {item.sku}</p>}
            <div className="flex justify-between gap-3">
              <span>
                {item.quantity} x {money(item.baseUnitPrice)}
              </span>
              <span>{money(item.baseSubtotal)}</span>
            </div>
          </div>
        ))}
      </section>

      <div className="my-2 border-t border-dashed border-black/40" />

      <div className="space-y-0.5">
        <ReceiptRow label="Subtotal" value={money(sale.baseSubtotal)} />
        {taxRates.map((rate) => (
          <ReceiptRow key={rate} label={`IVA ${rate} %`} value={money(sale.baseTaxTotal)} />
        ))}
        {sale.surchargeTotal > 0 && (
          <ReceiptRow label="Recargo" value={money(sale.surchargeTotal)} />
        )}
        {sale.transactionTaxTotal > 0 && (
          <ReceiptRow label="IGTF" value={money(sale.transactionTaxTotal)} />
        )}
        <div className="mt-1 flex justify-between gap-3 border-t border-black pt-1 text-sm font-bold">
          <span>Total</span>
          <span>{money(sale.total)}</span>
        </div>
      </div>

      {sale.offline && (
        <p className="mt-2 text-center font-semibold">VENTA PENDIENTE DE SINCRONIZACIÓN</p>
      )}

      <div className="my-2 border-t border-dashed border-black/40" />
      <p className="text-center">Gracias por su compra</p>
    </article>
  );
}
