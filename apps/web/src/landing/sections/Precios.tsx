import { useDemoModalStore } from '@/landing/store/demo-modal-store';

import type { Locale } from './types';

export function Precios({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const openDemo = useDemoModalStore((s) => s.openDemo);

  return (
    <section id="precios" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 ">
      <div className="max-w-7xl mx-auto">
        <div className="max-w-xl mb-12">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es ? (
              <>
                Precios por tienda.
                <br /> Gratis para la primera.
              </>
            ) : (
              <>
                Pricing per store.
                <br /> Free for the first one.
              </>
            )}
          </h2>
          <p className="mt-3 text-base text-gray-600 dark:text-slate-400">
            {es
              ? 'Comienza sin tarjeta de crédito y escala a medida que sumas cajas o sucursales.'
              : 'Start without a credit card and scale as you add tills or branches.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {/* Plan Básico */}
          <div className="p-7 rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#101615] flex flex-col justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {es ? 'Básico' : 'Basic'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                {es
                  ? 'Ideal para validar tu primer mostrador.'
                  : 'Ideal to validate your first counter.'}
              </p>
              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-extrabold text-gray-900 dark:text-white">$0</span>
                <span className="text-sm text-gray-500 dark:text-slate-400">/mes</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm text-gray-600 dark:text-slate-300">
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span> {es ? '1 tienda' : '1 store'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span> {es ? '1 caja' : '1 till'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span>{' '}
                  {es ? 'Reporte básico' : 'Basic report'}
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={openDemo}
              className="mt-8 w-full py-2.5 rounded-xl text-sm font-semibold border border-gray-300 dark:border-white/15 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              {es ? 'Comenzar gratis' : 'Start for free'}
            </button>
          </div>

          {/* Plan Profesional (Destacado) */}
          <div className="relative p-7 rounded-3xl border border-emerald-600/50 dark:ring-1 ring-emerald-400/60 dark:border-emerald-400 bg-emerald-50/30 dark:bg-[#0d1d18] shadow-xl shadow-emerald-600/10 dark:shadow-emerald-500/10 flex flex-col justify-between">
            <span className="absolute -top-3.5 right-6 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500 text-emerald-950 uppercase tracking-wide">
              {es ? 'Más popular' : 'Most popular'}
            </span>
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {es ? 'Profesional' : 'Professional'}
              </h3>
              <p className="text-xs text-gray-600 dark:text-slate-300 mt-1">
                {es
                  ? 'Todo lo necesario para operar con control fiscal.'
                  : 'Everything needed to operate with fiscal control.'}
              </p>
              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-extrabold text-gray-900 dark:text-white">$39</span>
                <span className="text-sm text-gray-500 dark:text-slate-400">/mes</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm text-gray-700 dark:text-slate-200">
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-600 dark:text-emeraldbrand-400">✓</span>{' '}
                  {es ? 'Multimoneda' : 'Multi-currency'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-600 dark:text-emeraldbrand-400">✓</span>{' '}
                  {es ? 'Inventario avanzado' : 'Advanced inventory'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-600 dark:text-emeraldbrand-400">✓</span>{' '}
                  {es ? 'Facturación fiscal' : 'Fiscal invoicing'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-600 dark:text-emeraldbrand-400">✓</span>{' '}
                  {es ? 'Control de tasa BCV' : 'BCV rate control'}
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={openDemo}
              className="mt-8 w-full py-2.5 rounded-xl text-sm font-semibold bg-emerald-400 text-[#06130e] hover:bg-emerald-300 dark:hover:bg-emerald-300 transition-colors cursor-pointer"
            >
              {es ? 'Elegir plan' : 'Choose plan'}
            </button>
          </div>

          {/* Plan Enterprise */}
          <div className="p-7 rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#101615] flex flex-col justify-between">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {es ? 'Enterprise' : 'Enterprise'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                {es
                  ? 'Para cadenas y operaciones multi-sede.'
                  : 'For chains and multi-site operations.'}
              </p>
              <div className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-extrabold text-gray-900 dark:text-white">$99</span>
                <span className="text-sm text-gray-500 dark:text-slate-400">/mes</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm text-gray-600 dark:text-slate-300">
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span>{' '}
                  {es ? 'Multi-sucursal' : 'Multi-branch'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span>{' '}
                  {es ? 'API personalizada' : 'Custom API'}
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-emeraldbrand-500">✓</span>{' '}
                  {es ? 'Soporte 24/7' : '24/7 support'}
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={openDemo}
              className="mt-8 w-full py-2.5 rounded-xl text-sm font-semibold border border-gray-300 dark:border-white/15 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              {es ? 'Contactar' : 'Contact'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
