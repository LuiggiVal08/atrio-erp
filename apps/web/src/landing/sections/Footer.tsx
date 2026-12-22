import { useDemoModalStore } from '@/landing/store/demo-modal-store';

import type { Locale } from './types';

type LinkItem = {
  href: string;
  es: string;
  en: string;
  action?: 'nav' | 'demo';
};

const LINK_GROUPS: Array<{
  titleEs: string;
  titleEn: string;
  items: LinkItem[];
}> = [
  {
    titleEs: 'Producto',
    titleEn: 'Product',
    items: [
      { href: '#dashboard', es: 'Caja rápida', en: 'Fast checkout', action: 'nav' },
      { href: '#dashboard', es: 'Inventario', en: 'Inventory', action: 'nav' },
      { href: '#modulos', es: 'Facturación', en: 'Invoicing', action: 'nav' },
      { href: '#precios', es: 'Precios', en: 'Pricing', action: 'nav' },
    ],
  },
  {
    titleEs: 'Módulos',
    titleEn: 'Modules',
    items: [
      { href: '#modulos', es: 'Multimoneda', en: 'Multi-currency', action: 'nav' },
      { href: '#modulos', es: 'Tasa BCV', en: 'BCV rate', action: 'nav' },
      { href: '#modulos', es: 'Multi-tenant', en: 'Multi-tenant', action: 'nav' },
      { href: '#modulos', es: 'Reportes', en: 'Reports', action: 'nav' },
    ],
  },
  {
    titleEs: 'Soporte',
    titleEn: 'Support',
    items: [
      { href: '#faq', es: 'Preguntas frecuentes', en: 'FAQs', action: 'nav' },
      { href: '#', es: 'Solicitar demo', en: 'Request demo', action: 'demo' },
      { href: '#', es: 'Centro de ayuda', en: 'Help center', action: 'demo' },
    ],
  },
  {
    titleEs: 'Legal',
    titleEn: 'Legal',
    items: [
      { href: '#', es: 'Términos de servicio', en: 'Terms of service', action: 'nav' },
      { href: '#', es: 'Política de privacidad', en: 'Privacy policy', action: 'nav' },
      { href: '#', es: 'Seguridad de datos', en: 'Data security', action: 'nav' },
    ],
  },
];

export function Footer({ locale, onNav }: { locale: Locale; onNav: (href: string) => void }) {
  const es = locale === 'es';
  const openDemo = useDemoModalStore((state) => state.openDemo);

  const handleLinkClick = (
    event: React.MouseEvent,
    item: LinkItem,
  ) => {
    event.preventDefault();
    if (item.action === 'demo') {
      openDemo();
    } else {
      onNav(item.href);
    }
  };

  return (
    <footer className="pt-16 pb-10 px-4 sm:px-6 lg:px-8 border-t border-gray-200/70 dark:border-white/[0.06] bg-stonewash-100/50 dark:bg-obsidian-950">
      <div className="max-w-7xl mx-auto">
        {/* Top CTA row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
          <h2 className="max-w-xl text-2xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es
              ? 'No vuelvas a decir "no hay sistema" ni "se agotó" jamás.'
              : 'Never say "no system" or "sold out" again.'}
          </h2>
          <button
            type="button"
            onClick={openDemo}
            className="shrink-0 px-6 py-3 rounded-xl text-sm font-semibold bg-gray-900 text-white hover:bg-gray-800 dark:bg-emeraldbrand-500 dark:text-obsidian-950 dark:hover:bg-emeraldbrand-400 transition-colors cursor-pointer"
          >
            {es ? 'Solicitar demo' : 'Request demo'}
          </button>
        </div>

        {/* Oversized branding banner + barcode strip */}
        <div className="rounded-3xl overflow-hidden border border-gray-200/90 dark:border-white/[0.09] bg-gradient-to-r from-emerald-100/80 via-stonewash-50 to-orange-100/70 dark:from-obsidian-850 dark:via-obsidian-900 dark:to-emeraldbrand-950/30 pt-8 sm:pt-12">
          <div className="px-6 text-center select-none">
            <div className="text-[20vw] sm:text-[130px] lg:text-[175px] font-black tracking-[-0.04em] leading-[0.84] text-gray-900 dark:text-emeraldbrand-200/95">
              ATRIO
            </div>
          </div>
          <div className="mt-6 relative h-14 sm:h-16 w-full flex items-center justify-center overflow-hidden text-gray-900 dark:text-emeraldbrand-400/70">
            <div className="barcode-strip absolute inset-0 opacity-90" aria-hidden="true" />
            <span className="relative z-10 px-4 py-1 rounded bg-white/95 dark:bg-obsidian-950/95 text-[10px] sm:text-xs font-mono font-bold tracking-[0.2em] text-gray-900 dark:text-emeraldbrand-300 border border-gray-200 dark:border-white/10">
              ATRIO ERP • FISCAL & STOCK SYSTEM
            </span>
          </div>
        </div>

        {/* 4-column links grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 py-12 text-sm">
          {LINK_GROUPS.map((group) => (
            <div key={group.titleEs}>
              <h4 className="font-bold text-gray-900 dark:text-white mb-3">
                {es ? group.titleEs : group.titleEn}
              </h4>
              <ul className="space-y-2 text-gray-600 dark:text-slate-400">
                {group.items.map((item) => (
                  <li key={item.es}>
                    <a
                      href={item.href}
                      onClick={(event) => handleLinkClick(event, item)}
                      className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors cursor-pointer"
                    >
                      {es ? item.es : item.en}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Copyright row */}
        <div className="pt-6 border-t border-gray-200/80 dark:border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500 dark:text-slate-500">
          <p>
            © 2026 Atrio ERP. {es ? 'Todos los derechos reservados.' : 'All rights reserved.'}
          </p>
          <p>
            {es
              ? 'Hecho para comercios en Venezuela y Colombia.'
              : 'Made for businesses in Venezuela and Colombia.'}
          </p>
        </div>
      </div>
    </footer>
  );
}
