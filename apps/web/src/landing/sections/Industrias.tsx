import type { Locale } from './types';
import { Store, Wrench, Pill, Coffee, Settings, Building2 } from 'lucide-react';

type Industry = {
  id: string;
  titleEs: string;
  titleEn: string;
  detailEs: string;
  detailEn: string;
  pillEs: string;
  pillEn: string;
  icon: typeof Store | typeof Wrench | typeof Pill | typeof Coffee | typeof Settings | typeof Building2;
  img?: string;
};

const industries: Industry[] = [
  {
    id: 'retail',
    titleEs: 'Retail y Minimarkets',
    titleEn: 'Retail and Minimarkets',
    detailEs: 'Cobro ágil con lector de código de barras, pagos mixtos y reposición inteligente de productos de alta rotación.',
    detailEn: 'Fast checkout with barcode scanner, mixed payments and smart restocking of high-turnover products.',
    pillEs: 'Multimoneda',
    pillEn: 'Multi-currency',
    icon: Store,
    img: '/img/grocery.jpg',
  },
  {
    id: 'ferreteria',
    titleEs: 'Ferreterías y Repuestos',
    titleEn: 'Hardware and Parts Stores',
    detailEs: 'Miles de referencias por código, marca o medida con actualización masiva de precios según la tasa del día.',
    detailEn: 'Thousands of references by code, brand or size with bulk price updates according to the daily rate.',
    pillEs: 'Códigos y medidas',
    pillEn: 'Codes and measures',
    icon: Wrench,
    img: '/img/hardware.jpg',
  },
  {
    id: 'farmacia',
    titleEs: 'Farmacias',
    titleEn: 'Pharmacies',
    detailEs: 'Trazabilidad clara de medicamentos, alertas preventivas por fecha de vencimiento y comprobantes fiscales al día.',
    detailEn: 'Clear medicine traceability, preventive expiry alerts and up-to-date fiscal receipts.',
    pillEs: 'Lotes y vencimientos',
    pillEn: 'Lots and expirations',
    icon: Pill,
    img: '/img/farmacias.jfif',
  },
  {
    id: 'panaderia',
    titleEs: 'Panaderías y Cafeterías',
    titleEn: 'Bakeries and Cafeterias',
    detailEs: 'Ventas rápidas en hora pico, cierre de turno por cajero y seguimiento diario de insumos y merma.',
    detailEn: 'Fast sales at peak hours, shift closing by cashier and daily tracking of inputs and waste.',
    pillEs: 'Control de mermas',
    pillEn: 'Waste control',
    icon: Coffee,
    img: '/img/bakery.jpg',
  },
  {
    id: 'taller',
    titleEs: 'Servicios y Talleres',
    titleEn: 'Workshops and Services',
    detailEs: 'Combina mano de obra y repuestos en una misma factura manteniendo el historial de cada cliente.',
    detailEn: 'Combines labor and parts in one invoice while keeping each client history.',
    pillEs: 'Servicios y repuestos',
    pillEn: 'Services and parts',
    icon: Settings,
    img: '/img/workshop.jpg',
  },
  {
    id: 'distribuidora',
    titleEs: 'Distribuidoras Multi-sucursal',
    titleEn: 'Multi-branch Distributors',
    detailEs: 'Centraliza depósitos, traslados y reportes de rentabilidad por sede bajo una sola arquitectura multi-tenant.',
    detailEn: 'Centralizes deposits, transfers and profitability reports by branch under a single multi-tenant architecture.',
    pillEs: 'Multi-tenant',
    pillEn: 'Multi-tenant',
    icon: Building2,
    img: '/img/wholesale.jpg',
  },
];

export function Industrias({ locale }: { locale: Locale }) {
  const es = locale === 'es';

  return (
    <section id="industrias" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 border-t border-gray-200/70 dark:border-white/[0.06]">
      <div className="max-w-7xl mx-auto">
        <div className="max-w-2xl mb-12">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emeraldbrand-500/10 text-emeraldbrand-700 dark:text-emeraldbrand-300 border border-emeraldbrand-500/20 mb-4">
            <Store className="w-3.5 h-3.5" />
            {es ? 'Comercios que usan Atrio' : 'Businesses using Atrio'}
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es ? 'Diseñado para las industrias reales de tu ciudad' : 'Designed for the real industries in your city'}
          </h2>
          <p className="mt-3 text-base text-gray-600 dark:text-slate-400">
            {es
              ? 'Ya sea un solo mostrador o una cadena con varias sedes, Atrio ERP se adapta al ritmo operativo de tu negocio.'
              : 'Whether a single counter or a chain with several branches, Atrio ERP adapts to your business operational pace.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {industries.map((ind) => {
            const Icon = ind.icon;
            const hasImg = !!ind.img;
            return (
              <div
                key={ind.id}
                className={
                  'p-6 rounded-3xl border border-gray-200/80 dark:border-white/[0.08] hover:border-emeraldbrand-500/30 transition-all flex flex-col justify-between gap-5 relative overflow-hidden' +
                  (hasImg
                    ? ' bg-gray-100 dark:bg-obsidian-950'
                    : ' bg-white dark:bg-obsidian-850')
                }
                style={{
                  backgroundImage: ind.img ? `url(${ind.img})` : undefined,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              >
                {hasImg && (
                  <div className="absolute inset-0 bg-black/[0.55] dark:bg-black/[0.65]" />
                )}
                <div className="relative z-10">
                  <div className="w-11 h-11 rounded-2xl bg-emeraldbrand-500/10 text-emeraldbrand-600 dark:text-emeraldbrand-400 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className={`text-lg font-bold ${hasImg ? 'text-white' : 'text-gray-900 dark:text-white'}`}>
                    {es ? ind.titleEs : ind.titleEn}
                  </h3>
                  <p className={`text-sm ${hasImg ? 'text-slate-200' : 'text-gray-600 dark:text-slate-400'} mt-1.5`}>
                    {es ? ind.detailEs : ind.detailEn}
                  </p>
                </div>
                <span className="self-start relative z-10 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emeraldbrand-500/10 text-emeraldbrand-700 dark:text-emeraldbrand-300 border border-emeraldbrand-500/20">
                  {es ? ind.pillEs : ind.pillEn}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
