import { CreditCard, DollarSign, BarChart3, FileText } from 'lucide-react';

import type { Locale } from './types';

export function Modulos({ locale }: { locale: Locale }) {
  const es = locale === 'es';

  return (
    <section id="modulos" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 ">
      <div className="max-w-7xl mx-auto">
        <div className="max-w-2xl mb-12">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white scroll-mt-24">
            {es
              ? 'De la caja al inventario, sin hojas de cálculo.'
              : 'From the register to inventory, without spreadsheets.'}
          </h2>
          <p className="mt-3 text-base text-gray-600 dark:text-slate-400">
            {es
              ? 'Cada módulo está diseñado para responder al ritmo real de un mostrador en Venezuela o Colombia.'
              : 'Each module is designed to respond to the real pace of a counter in Venezuela or Colombia.'}
          </p>
        </div>

        {/* Asymmetric 2-Row Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Caja rápida */}
          <div className="p-6 rounded-3xl border border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d1314] flex flex-col justify-between gap-6">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emeraldbrand-500/10 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center mb-4">
                <CreditCard className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {es ? 'Caja rápida' : 'Fast checkout'}
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-1.5">
                {es
                  ? 'Cobra en segundos con búsqueda inteligente, descuentos por ítem y cierre diario automático.'
                  : 'Charge in seconds with smart search, per-item discounts and automatic daily closing.'}
              </p>
            </div>
            {/* Mini POS Preview */}
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1415] border border-gray-200 dark:border-white/10 text-xs space-y-2">
              <div className="flex justify-between text-gray-500 dark:text-slate-400">
                <span>{es ? 'Subtotal (3 ítems)' : 'Subtotal (3 items)'}</span>
                <span>US$ 26.00</span>
              </div>
              <div className="flex justify-between text-gray-500 dark:text-slate-400">
                <span>IVA (16%)</span>
                <span>US$ 4.16</span>
              </div>
              <div className="pt-2 border-t border-gray-200 dark:border-white/[0.08] flex justify-between items-center font-bold text-gray-900 dark:text-white">
                <span>{es ? 'Total' : 'Total'}</span>
                <span className="px-2 py-0.5 rounded-md bg-emeraldbrand-500 text-obsidian-950">
                  US$ 30.16
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Multimoneda automática */}
          <div className="p-6 rounded-3xl border border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#11191a] flex flex-col justify-between gap-6">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emeraldbrand-500/10 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center mb-4">
                <DollarSign className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {es ? 'Multimoneda automática' : 'Automatic multi-currency'}
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-1.5">
                {es
                  ? 'Recibe pagos mixtos en USD, bolívares o pesos con conversión automática al instante.'
                  : 'Receive mixed payments in USD, bolívares or pesos with instant automatic conversion.'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#0d1415] border border-gray-200 dark:border-white/10 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                  {es ? 'Tasa BCV oficial' : 'Official BCV rate'}
                </p>
                <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-0.5">
                  36.50 Bs.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-400">
                USD ⇄ VES
              </span>
            </div>
          </div>

          {/* Card 3: Control de inventario */}
          <div className="p-6 rounded-3xl border border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#141f21] flex flex-col justify-between gap-6">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emeraldbrand-500/10 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center mb-4">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {es ? 'Control de inventario' : 'Inventory control'}
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-1.5">
                {es
                  ? 'Descuento automático por venta y alertas preventivas antes de quedarte sin mercancía.'
                  : 'Automatic discount per sale and preventive alerts before running out of stock.'}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1415] border border-gray-200 dark:border-white/10 flex items-end justify-between gap-2 h-24">
              <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <rect x="0" y="58" width="16.67" height="42" fill="#cbd5e1" rx="4" />
                <rect x="16.67" y="40" width="16.67" height="60" fill="#cbd5e1" rx="4" />
                <rect x="33.34" y="48" width="16.67" height="52" fill="#cbd5e1" rx="4" />
                <rect x="50.01" y="22" width="16.67" height="78" fill="#cbd5e1" rx="4" />
                <rect x="66.68" y="8" width="16.67" height="92" fill="#f59e0b" rx="4" />
                <rect x="83.35" y="34" width="16.67" height="66" fill="#cbd5e1" rx="4" />
                <polyline
                  points="8.33,58 25,40 41.67,48 58.34,22 75.01,8 91.67,34"
                  stroke="#10b981"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
            </div>
          </div>

          {/* Bottom Row: Card 4 Facturación fiscal (Span 1) */}
          <div className="md:col-span-1 p-6 rounded-3xl border border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d1314] flex flex-col justify-between gap-6">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emeraldbrand-500/10 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center mb-4">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {es ? 'Facturación fiscal' : 'Fiscal invoicing'}
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-1.5">
                {es
                  ? 'Comprobantes listos para auditoría, historial correlativo y control de impuestos sin fricción.'
                  : 'Receipts ready for audit, correlative history and tax control without friction.'}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1415] border-dashed border-gray-300 dark:border-white/15 font-mono text-[11px] space-y-1 text-gray-600 dark:text-slate-400">
              <div className="flex justify-between font-bold text-gray-900 dark:text-white">
                <span>FACTURA</span>
                <span>#0001148</span>
              </div>
              <div className="flex justify-between">
                <span>Base Imp.</span>
                <span>US$ 26.00</span>
              </div>
              <div className="flex justify-between">
                <span>IVA 16%</span>
                <span>US$ 4.16</span>
              </div>
              <div className="flex justify-between text-emeraldbrand-600 dark:text-emeraldbrand-400 font-semibold pt-1">
                <span>{es ? 'Estado' : 'Status'}</span>
                <span>Emitida ✓</span>
              </div>
            </div>
          </div>

          {/* Bottom Row: Card 5 Multi-tenant & reportes (Span 2, Highlighted Dark) */}
          <div className="md:col-span-2 p-7 rounded-3xl border border-emeraldbrand-500/25 bg-[#0f241e] text-white dark:bg-[#0f241e] dark:text-white border-emeraldbrand-500/35 shadow-xl shadow-black/[0.04] dark:shadow-black/40">
            <div className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 rounded-full bg-emeraldbrand-500/15 blur-3xl" />
            <div className="relative max-w-md">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emeraldbrand-500/15 text-emeraldbrand-300 border border-emeraldbrand-500/25 mb-4">
                {es ? 'Multi-tenant & reportes' : 'Multi-tenant & reports'}
              </span>
              <h3 className="text-2xl font-bold tracking-tight text-white">
                {es
                  ? 'Controla todas tus sucursales desde un solo panel'
                  : 'Control all your branches from one panel'}
              </h3>
              <p className="text-sm text-slate-300 mt-2">
                {es
                  ? 'Compara rentabilidad por sede, detecta mermas a tiempo y consolida tu cierre contable diario en minutos.'
                  : 'Compare profitability by branch, detect waste on time and consolidate your daily accounting close in minutes.'}
              </p>
            </div>
            <div className="relative flex flex-wrap items-end justify-between gap-6 pt-2">
              <div>
                <p className="text-4xl sm:text-5xl font-black tracking-tight text-amber-300 dark:text-emeraldbrand-400">
                  38%
                </p>
                <p className="text-xs font-medium text-slate-300 mt-1">
                  {es ? 'mejora en eficiencia operativa' : 'operational efficiency improvement'}
                </p>
              </div>
              <svg
                className="w-48 sm:w-64 h-16 text-emeraldbrand-400"
                viewBox="0 0 240 60"
                fill="none"
              >
                <path
                  d="M4 50 C40 46 70 28 110 34 C150 40 185 14 236 10"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="236" cy="10" r="4.5" fill="currentColor" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
