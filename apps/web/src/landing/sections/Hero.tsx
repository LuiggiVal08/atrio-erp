import { CreditCard, PackageMinus, FileCheck2, Check } from 'lucide-react';

import { useDemoModalStore } from '@/landing/store/demo-modal-store';

import type { Locale } from './types';

export function Hero({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const openDemo = useDemoModalStore((s) => s.openDemo);

  return (
    <section className="relative overflow-hidden pt-28 pb-12 sm:pt-32 sm:pb-16">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute inset-0 hero-glow-light dark:hero-glow-dark" />

      {/* Hero Background Image (con máscara suave y fallback) */}
      <div className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[68%] hero-ledger-mask overflow-hidden">
        <img
          src="/img/3office.webp"
          alt="Fondo visual de Atrio ERP"
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover object-center opacity-25 dark:opacity-30 mix-blend-multiply dark:mix-blend-luminosity scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-stonewash-50 via-stonewash-50/70 to-transparent dark:from-obsidian-900 dark:via-obsidian-900/75 dark:to-transparent" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Column: Copy + CTAs + Checkmarks */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border border-emeraldbrand-600/20 bg-emeraldbrand-500/10 text-emeraldbrand-700 dark:text-emeraldbrand-300 dark:border-emeraldbrand-400/20">
              <span className="w-2 h-2 rounded-full bg-emeraldbrand-500 animate-pulse" />
              {es
                ? 'Multimoneda • Tasa BCV integrada en tiempo real'
                : 'Multi-currency • Real-time BCV rate'}
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-gray-900 dark:text-white">
              {es ? 'Una venta,' : 'One sale,'}
              <br className="hidden sm:block" />
              {es ? 'todo conectado' : 'everything connected'}
            </h1>

            <p className="max-w-xl text-base sm:text-lg leading-relaxed text-gray-600 dark:text-slate-300/90">
              {es
                ? 'Atrio ERP conecta caja, inventario, productos y servicios en una sola operación de mostrador, con facturación multimoneda y control fiscal en tiempo real.'
                : 'Atrio ERP connects till, inventory, products and services in one counter operation, with multi-currency invoicing and real-time fiscal control.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={openDemo}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold bg-emeraldbrand-500 text-obsidian-950 hover:bg-emeraldbrand-400 shadow-lg shadow-emeraldbrand-500/20 transition-all cursor-pointer"
              >
                {es ? 'Comenzar ahora' : 'Get started now'} <span>→</span>
              </button>
              <a
                href="#tres-pasos"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold border border-gray-300 dark:border-white/15 bg-white/70 dark:bg-white/[0.04] text-gray-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/[0.12] dark:hover:border-white/[0.20] backdrop-blur-md transition-all"
              >
                {es ? 'Ver cómo funciona' : 'See how it works'}
              </a>
            </div>

            {/* Two subtle checkmarks */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm font-medium text-gray-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-2">
                <Check className="w-4 h-4 text-emeraldbrand-500" />
                {es ? 'Multi-tenant y multimoneda' : 'Multi-tenant and multi-currency'}
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="w-4 h-4 text-emeraldbrand-500" />
                {es ? 'Tasa BCV integrada' : 'Integrated BCV rate'}
              </span>
            </div>
          </div>

          {/* Right Column: Floating Glassmorphism Status Chips */}
          <div className="lg:col-span-5 flex flex-col gap-3.5 items-start lg:items-end justify-center pt-2 lg:pt-0">
            {/* Chip 1 */}
            <div className="animate-float-1 w-full sm:w-auto sm:min-w-[265px] lg:mr-8 flex items-center gap-3 px-4 py-3.5 rounded-2xl backdrop-blur-xl bg-white/80 dark:bg-[#0d1916]/80 border border-gray-200/80 dark:border-emeraldbrand-400/20 shadow-lg shadow-black/[0.05] dark:shadow-black/40">
              <div className="w-9 h-9 rounded-xl bg-emeraldbrand-500/15 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white leading-tight">
                  {es ? 'Caja registrada' : 'Cash recorded'}
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Operación #2026-1148 • US$ 30.16
                </p>
              </div>
              <span className="ml-auto w-2.5 h-2.5 rounded-full bg-emeraldbrand-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
            </div>

            {/* Chip 2 */}
            <div className="animate-float-2 w-full sm:w-auto sm:min-w-[265px] flex items-center gap-3 px-4 py-3.5 rounded-2xl backdrop-blur-xl bg-white/80 dark:bg-[#0d1916]/80 border border-gray-200/80 dark:border-emeraldbrand-400/20 shadow-lg shadow-black/[0.05] dark:shadow-black/40">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <PackageMinus className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white leading-tight">
                  {es ? 'Stock descontado (-1)' : 'Stock reduced (-1)'}
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  {es ? 'Actualizado en 2 sucursales' : 'Updated in 2 branches'}
                </p>
              </div>
              <span className="ml-auto text-[11px] font-semibold text-emeraldbrand-600 dark:text-emeraldbrand-400">
                Sync
              </span>
            </div>

            {/* Chip 3 */}
            <div className="animate-float-3 w-full sm:w-auto sm:min-w-[265px] lg:mr-12 flex items-center gap-3 px-4 py-3.5 rounded-2xl backdrop-blur-xl bg-white/80 dark:bg-[#0d1916]/80 border border-gray-200/80 dark:border-emeraldbrand-400/20 shadow-lg shadow-black/[0.05] dark:shadow-black/40">
              <div className="w-9 h-9 rounded-xl bg-emeraldbrand-500/15 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white leading-tight">
                  {es ? 'Comprobante emitido' : 'Receipt issued'}
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Tasa BCV 36.50 Bs. • 1,100.84 Bs.
                </p>
              </div>
              <span className="ml-auto w-2.5 h-2.5 rounded-full bg-emeraldbrand-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
