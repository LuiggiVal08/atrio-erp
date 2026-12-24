import { PlayCircle, Play, Video } from 'lucide-react';
import { useState } from 'react';

import { useDemoModalStore } from '@/landing/store/demo-modal-store';

import type { Locale } from './types';

const stepData = [
  {
    bar: 'atrio-erp.app/pos — Paso 01',
    titleEs: 'Caja rápida y cobro multimoneda',
    titleEn: 'Fast cash register and multi-currency payment',
    descEs: 'Espacio listo para incrustar tu grabación interactiva creada con Recordly.',
    descEn: 'Space ready to embed your interactive recording created with Recordly.',
    duration: '0:42',
  },
  {
    bar: 'atrio-erp.app/inventory — Paso 02',
    titleEs: 'Inventario descontado al instante',
    titleEn: 'Inventory deducted instantly',
    descEs: 'Muestra cómo el stock se actualiza en vivo en cada sucursal al confirmar la venta.',
    descEn: 'Shows how stock updates live in each branch when the sale is confirmed.',
    duration: '0:35',
  },
  {
    bar: 'atrio-erp.app/invoices — Paso 03',
    titleEs: 'Comprobante fiscal y tasa BCV',
    titleEn: 'Fiscal receipt and BCV rate',
    descEs:
      'Visualiza la emisión automática con IVA, correlativo fiscal y conversión en bolívares.',
    descEn: 'View automatic issuance with VAT, fiscal correlative and bolívar conversion.',
    duration: '0:50',
  },
] as const;

export function TresPasos({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const openDemo = useDemoModalStore((s) => s.openDemo);
  const [activeStep, setActiveStep] = useState<number>(0);

  return (
    <section id="tres-pasos" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 ">
      <div className="max-w-7xl mx-auto">
        <div className="max-w-2xl mb-12">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emeraldbrand-500/10 text-emeraldbrand-700 dark:text-emeraldbrand-300 border border-emeraldbrand-500/20 mb-4">
            <PlayCircle className="w-3.5 h-3.5" />
            {es ? 'Recorrido en video' : 'Video tour'}
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es ? 'Tres pasos, una venta' : 'Three steps, one sale'}
          </h2>
          <p className="mt-3 text-base text-gray-600 dark:text-slate-400">
            {es
              ? 'Mira cómo una sola operación de mostrador actualiza automáticamente la caja, descuenta el inventario y emite el comprobante fiscal multimoneda.'
              : 'Watch how a single counter operation automatically updates the till, reduces inventory, and issues the multi-currency fiscal receipt.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: 3 Interactive Step Tabs */}
          <div className="lg:col-span-5 space-y-3" id="stepTabs">
            {stepData.map((step, idx) => {
              const active = activeStep === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  data-step={String(idx)}
                  onClick={() => setActiveStep(idx)}
                  className={`step-card w-full text-left p-5 rounded-2xl border transition-all cursor-pointer ${
                    active
                      ? 'active border-emeraldbrand-500/40 bg-emeraldbrand-50/50 dark:bg-emeraldbrand-500/[0.08]'
                      : 'bg-gray-50 dark:bg-[#0d1314] border-gray-200 dark:border-white/10 hover:border-emeraldbrand-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className={`text-xs font-bold tracking-wide ${active ? 'text-emeraldbrand-700 dark:text-emeraldbrand-400' : 'text-gray-500 dark:text-slate-400'}`}
                    >
                      {`0${idx + 1} • ${es ? ['MOSTRADOR', 'INVENTARIO', 'CONTROL FISCAL'][idx] : ['COUNTER', 'INVENTORY', 'FISCAL CONTROL'][idx]}`}
                    </span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-gray-100 dark:bg-[#0f1917] text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-white/10">
                      {step.duration}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    {es ? step.titleEs : step.titleEn}
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
                    {es ? step.descEs : step.descEn}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right: Recordly Video Embed Frame */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-emerald-500/20 bg-[#0c1614] shadow-2xl overflow-hidden">
              {/* Browser / macOS Top Bar */}
              <div className="px-4 py-3 border-b border-gray-200/80 dark:border-white/[0.08] bg-gray-50 dark:bg-obsidian-900/90 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400/90" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/90" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emeraldbrand-400/90" />
                  <span
                    id="recordlyBarTitle"
                    className="ml-3 text-xs font-medium text-gray-500 dark:text-slate-400 truncate"
                  >
                    {stepData[activeStep].bar}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-300 border border-emeraldbrand-500/25 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emeraldbrand-500 animate-pulse" />
                  RECORDLY EMBED
                </span>
              </div>

              {/* Video Viewport */}
              <div className="relative aspect-video bg-[#0c1614] border border-emerald-500/20 flex flex-col items-center justify-center p-6 text-center overflow-hidden">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.16),transparent_70%)]" />

                <div className="relative z-10 flex flex-col items-center max-w-md">
                  <button
                    type="button"
                    onClick={openDemo}
                    aria-label={es ? 'Reproducir demostración de Recordly' : 'Play Recordly demo'}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emeraldbrand-500 text-obsidian-950 hover:bg-emeraldbrand-400 hover:scale-105 transition-all flex items-center justify-center shadow-2xl shadow-emeraldbrand-500/30 mb-5 cursor-pointer"
                  >
                    <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" />
                  </button>
                  <p id="recordlyVideoTitle" className="text-lg sm:text-xl font-bold text-white">
                    {es ? stepData[activeStep].titleEs : stepData[activeStep].titleEn}
                  </p>
                  <p id="recordlyVideoDesc" className="text-xs sm:text-sm text-slate-400 mt-1.5">
                    {es ? stepData[activeStep].descEs : stepData[activeStep].descEn}
                  </p>
                </div>

                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[11px] font-mono text-slate-300">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 border border-white/10 backdrop-blur-md">
                    <Video className="w-3.5 h-3.5 text-emeraldbrand-400" />
                    1080p • 60fps
                  </span>
                  <span
                    id="recordlyDuration"
                    className="px-2.5 py-1 rounded-full bg-black/50 border border-white/10 backdrop-blur-md"
                  >
                    {stepData[activeStep].duration}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
