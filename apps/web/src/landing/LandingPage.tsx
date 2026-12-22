import { Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useThemeStore } from '@/core/store/theme-store';
import { getCurrencySymbol } from '@/shared/lib/currency';
import { BrandLockup } from '@/shared/ui/BrandLockup';

import { Header } from './Header';

type Locale = 'es' | 'en';
type LegalKind = 'terms' | 'privacy';

const CURRENCY_SYMBOL = getCurrencySymbol('USD');
const COOKIE_CONSENT_KEY = 'atrio-cookie-consent';

function hasCookieConsent() {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(COOKIE_CONSENT_KEY) !== null
    );
  } catch {
    return false;
  }
}

const PAINS = [
  {
    es: 'La caja no cuadra al cierre',
    en: 'The register does not balance at close',
    detailEs: 'Cobros, métodos de pago y movimientos quedan registrados en la misma operación.',
    detailEn: 'Payments, methods, and movements are recorded in the same operation.',
  },
  {
    es: 'El stock no refleja lo vendido',
    en: 'Stock does not reflect what was sold',
    detailEs: 'Al confirmar la venta, el inventario se descuenta y deja rastro trazable.',
    detailEn: 'When a sale is confirmed, inventory is reduced with a traceable record.',
  },
  {
    es: 'Productos y servicios van por separado',
    en: 'Products and services are handled separately',
    detailEs:
      'Puedes cobrar productos, servicios y artículos elaborados en un solo flujo de mostrador.',
    detailEn: 'You can charge products, services, and made items in one counter flow.',
  },
  {
    es: 'Comprar insumos y producir es difícil de controlar',
    en: 'Buying inputs and producing is hard to control',
    detailEs: 'Registra consumo de insumos y salida por tanda para mantener la operación visible.',
    detailEn: 'Record input consumption and batch output to keep the operation visible.',
  },
];

const INDUSTRIES = [
  {
    es: 'Alimentos y bebidas',
    en: 'Food and beverage',
    image: '/img/cafe.jpg',
    detailEs: 'Panaderías, cafeterías y restaurantes con operación ágil de mostrador.',
    detailEn: 'Bakeries, cafés, and restaurants with fast counter operations.',
    bulletsEs: [
      'Compra de insumos y control de inventario',
      'Elaboración ligera y salida por tanda',
      'Venta rápida con caja y comprobante',
    ],
    bulletsEn: [
      'Input purchasing and inventory control',
      'Light production and batch output',
      'Fast sales with cash and receipt',
    ],
  },
  {
    es: 'Sublimación y personalizados',
    en: 'Sublimation and custom work',
    image: '/img/sublimation.jpg',
    detailEs: 'Compra materia prima, transforma y cobra el trabajo realizado.',
    detailEn: 'Buy materials, transform them, and charge for the work done.',
    bulletsEs: [
      'Materia prima, producto final y servicio en el mismo cobro',
      'Trazabilidad de lo vendido y lo consumido',
    ],
    bulletsEn: [
      'Materials, finished product, and service in one charge',
      'Traceability of what was sold and consumed',
    ],
  },
  {
    es: 'Talleres y servicios técnicos',
    en: 'Workshops and technical services',
    image: '/img/workshop.jpg',
    detailEs: 'Cobra mano de obra y repuestos sin separar la operación.',
    detailEn: 'Charge labor and parts without splitting the operation.',
    bulletsEs: [
      'Servicios sin stock y repuestos con stock',
      'Comprobante y pagos en el mismo flujo',
    ],
    bulletsEn: [
      'Services without stock and parts with stock',
      'Receipt and payments in the same flow',
    ],
  },
  {
    es: 'Ferreterías y repuestos',
    en: 'Hardware and parts stores',
    image: '/img/hardware.jpg',
    detailEs: 'Controla referencias, unidades y ventas de alto volumen.',
    detailEn: 'Control references, units, and high-volume sales.',
    bulletsEs: ['Búsqueda por SKU o nombre en mostrador', 'Movimientos de inventario con rastro'],
    bulletsEn: ['Search by SKU or name at the counter', 'Inventory movements with traceability'],
  },
  {
    es: 'Abastos y minimarkets',
    en: 'Groceries and minimarkets',
    image: '/img/grocery.jpg',
    detailEs: 'Mantén la rotación diaria y el cierre de caja bajo control.',
    detailEn: 'Keep daily rotation and cash close under control.',
    bulletsEs: ['Ventas rápidas y stock bajo visible', 'Cierre diario con operaciones registradas'],
    bulletsEn: ['Fast sales and visible low stock', 'Daily close with recorded operations'],
  },
  {
    es: 'Distribuidoras y mayoristas',
    en: 'Distributors and wholesalers',
    image: '/img/wholesale.jpg',
    detailEs: 'Gestiona compras, stock por almacén y ventas con mayor volumen.',
    detailEn: 'Manage purchasing, warehouse stock, and higher-volume sales.',
    bulletsEs: [
      'Compras, proveedores y recepción de mercancía',
      'Inventario multi-almacén y documentos comerciales',
    ],
    bulletsEn: [
      'Purchasing, suppliers, and goods receiving',
      'Multi-warehouse inventory and commercial documents',
    ],
  },
];

const MODULE_BLOCKS = [
  {
    id: 'inventory',
    es: 'Inventario',
    en: 'Inventory',
    manualImage: '/img/manual-inventory.jpg',
    painEs:
      'Cuando el stock se lleva de memoria o en hojas sueltas, vender se vuelve una apuesta: faltan productos, sobran otros y nadie sabe dónde está el quiebre.',
    painEn:
      'When stock lives in memory or loose sheets, selling becomes a gamble: products run out, others pile up, and no one knows where the break happened.',
  },
  {
    id: 'pos',
    es: 'Ventas y POS',
    en: 'Sales and POS',
    manualImage: '/img/manual-pos.jpg',
    painEs:
      'Cobrar lento, anotar mal o separar productos de servicios hace que cada venta tome más tiempo y deje errores que aparecen al cierre.',
    painEn:
      'Slow checkout, bad notes, or splitting products from services makes every sale take longer and leaves errors that show up at close.',
  },
  {
    id: 'cash',
    es: 'Caja y pagos',
    en: 'Cash and payments',
    manualImage: '/img/manual-cash.jpg',
    painEs:
      'Si la caja se cuadra al final del día "más o menos", el negocio pierde visibilidad: no sabes qué entró, qué salió ni dónde se fue la diferencia.',
    painEn:
      'If the register is balanced "more or less" at day end, the business loses visibility: you don\'t know what came in, what went out, or where the difference went.',
  },
  {
    id: 'purchasing',
    es: 'Compras',
    en: 'Purchasing',
    manualImage: '/img/manual-purchasing.jpg',
    painEs:
      'Comprar sin comparar costos, proveedores y recepciones convierte el reabastecimiento en gasto ciego y erosiona el margen sin que lo notes.',
    painEn:
      'Buying without comparing costs, suppliers, and receipts turns restocking into blind spending and erodes margin before you notice.',
  },
  {
    id: 'production',
    es: 'Producción ligera',
    en: 'Light production',
    manualImage: '/img/manual-production.jpg',
    painEs:
      'Cuando transformas insumos sin registrar consumo y salida, no sabes cuánto te cuesta producir ni si la venta realmente dejó ganancia.',
    painEn:
      "When you transform inputs without recording consumption and output, you don't know what production costs or whether the sale actually made profit.",
  },
  {
    id: 'hr',
    es: 'RRHH y nómina',
    en: 'HR and payroll',
    manualImage: '/img/manual-hr.jpg',
    painEs:
      'Llevar personas, pagos y registros por mensajes o planillas dispersas genera errores, reclamos y tiempo perdido en tareas que deberían ser simples.',
    painEn:
      'Managing people, payments, and records through messages or scattered spreadsheets creates errors, claims, and wasted time on tasks that should be simple.',
  },
];

const FAQS = [
  {
    qEs: '¿Funciona para mi país?',
    qEn: 'Does it work for my country?',
    aEs: 'Atrio es multi-tenant y está pensado para operar en distintos países. La configuración fiscal y operativa depende de la localización activa y las capacidades disponibles.',
    aEn: 'Atrio is multi-tenant and designed to operate across countries. Fiscal and operational setup depends on the active localization and available capabilities.',
  },
  {
    qEs: '¿Puedo vender productos y servicios en la misma operación?',
    qEn: 'Can I sell products and services in the same operation?',
    aEs: 'Sí. Atrio puede manejar productos, servicios y artículos elaborados dentro del flujo de venta de mostrador, según la configuración del catálogo.',
    aEn: 'Yes. Atrio can handle products, services, and made items within the counter sales flow, depending on catalog configuration.',
  },
  {
    qEs: '¿Puedo controlar insumos y producción?',
    qEn: 'Can I control inputs and production?',
    aEs: 'Sí, para transformación ligera: puedes registrar consumo de insumos y salida por tanda. No se plantea como MRP complejo ni receta exacta por unidad.',
    aEn: 'Yes, for light transformation: you can record input consumption and batch output. It is not positioned as complex MRP or exact per-unit recipes.',
  },
  {
    qEs: '¿Cómo maneja impuestos y facturación?',
    qEn: 'How does it handle taxes and invoicing?',
    aEs: 'Atrio soporta configuración de impuestos y documentos comerciales. El cumplimiento fiscal específico depende del país, la localización y los requisitos aplicables.',
    aEn: 'Atrio supports tax and commercial document configuration. Specific fiscal compliance depends on the country, localization, and applicable requirements.',
  },
  {
    qEs: '¿Mis datos están separados por empresa?',
    qEn: 'Is my data separated by company?',
    aEs: 'La plataforma está diseñada como multi-tenant, con separación por empresa/tenant. Los detalles de despliegue y acceso se definen según la implementación.',
    aEn: 'The platform is designed as multi-tenant, with separation by company/tenant. Deployment and access details are defined per implementation.',
  },
  {
    qEs: '¿Cómo puedo obtener acceso o conocer el modelo comercial?',
    qEn: 'How can I get access or learn about the commercial model?',
    aEs: 'El modelo comercial está en definición. Escríbenos por el formulario de contacto y te contamos la opción más adecuada para tu operación.',
    aEn: 'The commercial model is being defined. Contact us through the form and we will discuss the most suitable option for your operation.',
  },
];

const FEATURE_GROUPS = [
  {
    es: 'Vender',
    en: 'Sell',
    itemsEs: [
      'Punto de venta',
      'Cotizaciones',
      'Facturas',
      'Devoluciones',
      'Clientes',
      'Listas de precios',
      'Descuentos',
      'Comisiones',
    ],
    itemsEn: [
      'Point of sale',
      'Quotes',
      'Invoices',
      'Returns',
      'Customers',
      'Price lists',
      'Discounts',
      'Commissions',
    ],
    summaryEs: 'La venta nace, se cobra y se deja contada en un solo lugar.',
    summaryEn: 'The sale is created, paid and recorded in one place.',
  },
  {
    es: 'Controlar',
    en: 'Control',
    itemsEs: [
      'Inventario',
      'Movimientos',
      'Compras',
      'Proveedores',
      'Traspasos',
      'Conteos',
      'Alertas',
      'Reportes',
    ],
    itemsEn: [
      'Inventory',
      'Movements',
      'Purchasing',
      'Suppliers',
      'Transfers',
      'Stock counts',
      'Alerts',
      'Reports',
    ],
    summaryEs: 'Cada producto dice dónde está y de dónde viene.',
    summaryEn: 'Every item says where it is and where it came from.',
  },
  {
    es: 'Decidir',
    en: 'Decide',
    itemsEs: [
      'Caja',
      'Conciliación',
      'Ventas por día',
      'Productos top',
      'Márgenes',
      'Impuestos',
      'Auditoría',
      'Exportación',
    ],
    itemsEn: [
      'Cash',
      'Reconciliation',
      'Sales by day',
      'Top products',
      'Margins',
      'Taxes',
      'Audit trail',
      'Export',
    ],
    summaryEs: 'El cierre del día llega con los números ya ordenados.',
    summaryEn: 'Closing time arrives with the numbers already in order.',
  },
];

function formatMoney(value: number, locale: Locale): string {
  const formatted = new Intl.NumberFormat(locale === 'es' ? 'es-VE' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${CURRENCY_SYMBOL}${formatted}`;
}

function readAmount(value: string): number {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getDemoAmounts(amount: string) {
  const value = readAmount(amount);
  const cash = Math.max(30, Math.ceil(value / 10) * 10);
  return { value, cash, change: cash - value };
}

function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(() =>
    typeof window !== 'undefined' && localStorage.getItem('atrio-locale') === 'en' ? 'en' : 'es',
  );
  const setLocale = useCallback((next: Locale) => {
    localStorage.setItem('atrio-locale', next);
    setLocaleState(next);
  }, []);
  return { locale, setLocale };
}

function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={{
        transitionDelay: `${delay}ms`,
        transitionDuration: `${Math.min(600 + delay, 900)}ms`,
      }}
    >
      {children}
    </div>
  );
}

function Hero({
  locale,
  onNav,
  cookiesVisible,
}: {
  locale: Locale;
  onNav: (href: string) => void;
  cookiesVisible: boolean;
}) {
  const es = locale === 'es';

  return (
    <section className="relative flex min-h-svh flex-row flex-nowrap items-center justify-center overflow-hidden">
      {/* Background image only on right half, fading to left */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'url("/img/3office.webp")',
          backgroundSize: 'contain',
          backgroundPosition: 'center right',
          backgroundRepeat: 'no-repeat',
          maskImage: 'linear-gradient(to left, black 0%, transparent 60%)',
          WebkitMaskImage: 'linear-gradient(to left, black 0%, transparent 60%)',
        }}
      />

      <div
        className={`flex flex-col flex-1 max-w-fit ${cookiesVisible ? 'justify-start pt-[240px]' : 'justify-end pt-20'}`}
      >
        <h1 className="max-w-[15ch] font-brand text-[40px] font-extrabold leading-[1.05] tracking-tight text-text-primary md:text-[48px]">
          {es ? 'Una venta, todo conectado' : 'One sale, everything connected'}
        </h1>
        <p className="mt-5 max-w-[44ch] text-[16px] leading-normal text-text-primary">
          {es
            ? 'Atrio ERP conecta caja, inventario, productos y servicios en una sola operación de mostrador, con facturación multimoneda y control fiscal en tiempo real.'
            : 'Atrio ERP connects till, inventory, products and services in one counter operation, with multi-currency invoicing and real-time fiscal control.'}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <a
            href="#contact"
            onClick={(event) => {
              event.preventDefault();
              onNav('#contact');
            }}
            className="inline-flex h-[44px] items-center justify-center bg-[#10b981] px-6 text-[16px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0e9f7e] active:scale-[0.98] rounded-full"
          >
            {es ? 'Comenzar ahora →' : 'Get started →'}
          </a>
          <a
            href="#workflow"
            onClick={(event) => {
              event.preventDefault();
              onNav('#workflow');
            }}
            className="inline-flex h-[44px] items-center justify-center border border-white/20 bg-transparent px-6 text-[16px] font-medium text-white transition-[background-color,border-color] duration-150 hover:bg-white/5 rounded-full"
          >
            {es ? 'Ver cómo funciona' : 'See how it works'}
          </a>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-4 text-[14px] text-text-secondary">
          {['Multi-tenant y multimoneda', 'Modo offline disponible', 'Tasa BCV integrada'].map(
            (txt, i) => (
              <span key={i} className="flex items-center gap-1.5">
                <span className="text-[#12b79a]">✓</span> {txt}
              </span>
            ),
          )}
        </div>
      </div>

      <Reveal
        className="relative flex min-h-[58svh] items-center justify-center py-24 flex-1 max-w-fit"
        delay={120}
      >
        <div className="relative w-full max-w-fit mx-auto">
          {/* ===== CONTENEDOR FLOTANTE PRINCIPAL (Demo con chips internos) ===== */}
          <div className="relative mx-auto w-full max-w-[680px]" style={{ maxWidth: '500px' }}>
            {/* 1. Contenedor con perspectiva nativa de Tailwind v4 */}
            <div className="flex items-center justify-center perspective-normal">
              {/* 2. Contenedor de la demo - fondo y blur en hijo absoluto con z-index -1 */}
              <div
                className="
                relative
                p-2
                transform-3d -rotate-y-20 rotate-x-5
                transition-all duration-500 ease-out
                hover:-rotate-y-10 hover:rotate-x-2 hover:scale-[1.02]
              "
              >
                {/* Fondo, blur y rounded en hijo absoluto con z-index -1 */}
                <div className="pointer-events-none absolute inset-0 rounded-[22px] bg-[#1a1f26]/40 backdrop-blur-xl -z-10" />

                {/* Halo / resplandor trasero (Glow) */}
                <div className="pointer-events-none absolute -inset-6 rounded-3xl bg-emerald-500/15 blur-3xl" />

                {/* Contenedor interno: demo + chips timeline */}
                <div className="relative flex flex-col">
                  {/* 3. Captura del sistema - max-w-500, sin marco ni sombra viselaje */}
                  <img
                    src="/img/capture-pos.png"
                    alt={es ? 'Demo de Caja Rápida en Atrio ERP' : 'Atrio ERP Caja Rápida demo'}
                    className="relative block w-full max-w-[500px] aspect-[4/3] rounded-[14px] object-fill"
                    loading="lazy"
                    decoding="async"
                  />

                  {/* ===== CHIPS TIMELINE (absolute, bottom-right del marco, gap-8) ===== */}
                  <div
                    className="relative flex flex-col items-center gap-0 mt-4 pb-4"
                    style={{
                      padding: 0,
                      gap: '8px',
                      position: 'absolute',
                      bottom: 'calc(50% - 250px)',
                      right: 'calc(50% - 90px)',
                    }}
                  >
                    {/* Línea vertical conectora (timeline) */}
                    <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-gradient-to-b from-emerald-400/60 via-emerald-500/80 to-emerald-400/60" />

                    {/* Chip 1: Caja registrada */}
                    <div className="relative z-10 w-full max-w-[280px]">
                      <div
                        className="flex items-center gap-3 rounded-full border border-emerald-400/30 px-4 py-1 backdrop-blur-md shadow-lg"
                        style={{
                          backgroundColor:
                            'color-mix(in oklab, var(--color-emerald-500) 10%, transparent)',
                        }}
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20">
                          <span
                            className="h-2.5 w-2.5 rounded-full bg-emerald-400"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="flex-1 text-left">
                          <p className="text-xs font-medium text-emerald-50">
                            {es ? 'Caja registrada' : 'Cash recorded'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Chip 2: Stock descontado (-1) */}
                    <div className="relative z-10 w-full max-w-[280px]">
                      <div
                        className="flex items-center gap-3 rounded-full border border-emerald-400/30 px-4 py-1 backdrop-blur-md shadow-lg"
                        style={{
                          backgroundColor:
                            'color-mix(in oklab, var(--color-emerald-500) 10%, transparent)',
                        }}
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20">
                          <span
                            className="h-2.5 w-2.5 rounded-full bg-emerald-400"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="flex-1 text-left">
                          <p className="text-xs font-medium text-emerald-50">
                            {es ? 'Stock descontado (-1)' : 'Stock reduced (-1)'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Chip 3: Comprobante emitido */}
                    <div className="relative z-10 w-full max-w-[280px]">
                      <div
                        className="flex items-center gap-3 rounded-full border border-emerald-400/30 px-4 py-1 backdrop-blur-md shadow-lg"
                        style={{
                          backgroundColor:
                            'color-mix(in oklab, var(--color-emerald-500) 10%, transparent)',
                        }}
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20">
                          <span
                            className="h-2.5 w-2.5 rounded-full bg-emerald-400"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="flex-1 text-left">
                          <p className="text-xs font-medium text-emerald-50">
                            {es ? 'Comprobante emitido' : 'Receipt issued'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ===== PAYMENT CARD (absolute, middle-right, glass effect) ===== */}
                  <div
                    className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-2/4 z-20 w-[280px]"
                    style={{ width: 'auto' }}
                  >
                    <div
                      className="relative rounded-2xl border border-white/10 bg-[#0f1419]/80 px-5 py-5 backdrop-blur-2xl shadow-[0_25px_50px_rgba(0,0,0,0.6)] ring-1 ring-emerald-400/20"
                      style={{
                        gap: '6px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      {/* Total amount - large */}
                      <div className="mb-4" style={{ marginBottom: 0 }}>
                        <p
                          className="font-bold leading-tight tabular-nums text-[36px] text-white"
                          style={{ fontSize: '20px', fontWeight: 400, textAlign: 'center' }}
                        >
                          US$ 30.16
                        </p>
                      </div>

                      {/* Operation # */}
                      <div className="mb-4 text-sm text-text-secondary" style={{ marginBottom: 0 }}>
                        <span
                          className="font-medium text-text-primary"
                          style={{ fontSize: '10px' }}
                        >
                          Operación #2026-1148
                        </span>
                      </div>

                      {/* Pagado badge - button style */}
                      <div className="mb-4" style={{ marginBottom: 0 }}>
                        <span
                          className="bg-emerald-500 font-bold gap-2 h-8 inline-flex items-center px-3 py-1 rounded-full shadow-lg text-[11px] text-white"
                          style={{ width: '100%', textAlign: 'center', justifyContent: 'center' }}
                        >
                          <span className="h-2 w-2 rounded-full bg-white/30" aria-hidden="true" />
                          Pagado
                        </span>
                      </div>

                      {/* Foreign exchange rate */}
                      <div
                        className="mb-4 p-3 rounded-xl border border-white/5 bg-white/5"
                        style={{ marginBottom: 0, padding: 0 }}
                      >
                        <div
                          className="flex items-center justify-between gap-4 text-sm"
                          style={{ display: 'flex', justifyContent: 'space-between' }}
                        >
                          <div
                            className="flex-1"
                            style={{
                              fontSize: '10px',
                              display: 'flex',
                              justifyContent: 'space-between',
                            }}
                          >
                            <p
                              className="text-text-secondary text-[11px] uppercase tracking-wider mb-0.5"
                              style={{ fontSize: 'unset' }}
                            >
                              {es ? 'Tasa BCV' : 'BCV Rate'}
                            </p>
                            <p className="font-medium text-white">36.50 Bs.</p>
                          </div>
                        </div>
                      </div>

                      {/* Total at exchange rate */}
                      <div className="pt-3 border-t border-white/10" style={{ paddingTop: 0 }}>
                        <div
                          className="flex items-center justify-between"
                          style={{ display: 'flex', justifyContent: 'flex-end' }}
                        >
                          <span className="text-lg font-bold text-emerald-400">1,100.84 Bs.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function PainPointsSection({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  return (
    <section className="bg-surface px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <h2 className="font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es ? 'Cuando el mostrador se complica' : 'When the counter gets complicated'}
            </h2>
            <p className="mt-5 max-w-[38ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'Atrio está pensado para operaciones donde vender, cobrar, descontar stock y entregar comprobante deben ocurrir juntos.'
                : 'Atrio is built for operations where selling, collecting, reducing stock, and issuing a receipt must happen together.'}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:col-span-8">
            {PAINS.map((pain, index) => (
              <Reveal key={pain.es} delay={index * 60} className="bg-canvas px-5 py-6">
                <p className="font-brand text-[18px] font-bold leading-[1.25] text-text-primary">
                  {es ? pain.es : pain.en}
                </p>
                <p className="mt-3 text-[15px] leading-normal text-text-secondary">
                  {es ? pain.detailEs : pain.detailEn}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function FeaturesSection({ locale }: { locale: Locale }) {
  const es = locale === 'es';

  return (
    <section id="modules" className="bg-canvas px-6 py-[16svh] md:px-10">
      <Reveal>
        <h2 className="font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
          {es ? 'Todo lo que se mueve contigo' : 'Everything that moves with you'}
        </h2>
        <div className="mt-20 grid grid-cols-1 gap-10 md:mt-24 md:grid-cols-3 md:gap-6">
          {FEATURE_GROUPS.map((group, index) => {
            const items = es ? group.itemsEs : group.itemsEn;
            const visible = items.slice(0, 4);
            const extra = items.slice(4);

            return (
              <Reveal key={group.es} delay={index * 60}>
                <h3 className="font-brand text-[16px] font-bold text-text-primary">
                  {es ? group.es : group.en}
                </h3>
                <ul className="mt-6 space-y-1 text-[16px] leading-[1.25] text-text-primary">
                  {visible.map((item) => (
                    <li key={item} className="flex min-h-[28px] items-center">
                      {item}
                    </li>
                  ))}
                  <li>
                    <details className="group">
                      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center text-[14px] text-text-secondary transition-colors duration-150 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-focus">
                        <span className="group-open:hidden">
                          {es ? 'Ver los 4 restantes' : 'See 4 more'}
                        </span>
                        <span className="hidden group-open:inline">
                          {es ? 'Ver menos' : 'See less'}
                        </span>
                      </summary>
                      <ul className="space-y-1 pb-2">
                        {extra.map((item) => (
                          <li key={item} className="flex min-h-[28px] items-center">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                </ul>
                <p className="mt-6 text-[15px] leading-[1.4] text-text-secondary">
                  {es ? group.summaryEs : group.summaryEn}
                </p>
              </Reveal>
            );
          })}
        </div>
      </Reveal>
    </section>
  );
}

function OperationPreview({
  kind,
  locale,
  amount,
}: {
  kind: 'cart' | 'payment' | 'receipt';
  locale: Locale;
  amount: string;
}) {
  const es = locale === 'es';
  const { value, cash, change } = getDemoAmounts(amount);
  const money = formatMoney(value, locale);

  if (kind === 'cart') {
    return (
      <div className="flex min-h-[260px] flex-col justify-between">
        <div>
          <p className="text-[32px] font-medium tabular-nums text-text-primary md:text-[40px]">
            {money}
          </p>
          <p className="mt-2 text-[14px] text-text-secondary">
            {es ? 'Subtotal de la venta' : 'Sale subtotal'}
          </p>
        </div>
        <div className="mt-8 space-y-3 text-[14px]">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-text-secondary">{es ? 'Producto' : 'Item'}</span>
            <span className="text-text-primary">
              {es ? 'Tubo PVC 1/2" · 3 und' : 'PVC pipe 1/2" · 3 units'}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-text-secondary">SKU</span>
            <span className="text-text-primary">SKU-0142</span>
          </div>
        </div>
      </div>
    );
  }

  if (kind === 'payment') {
    return (
      <div className="flex min-h-[260px] flex-col justify-between">
        <div>
          <p className="text-[32px] font-medium tabular-nums text-text-primary md:text-[40px]">
            {money}
          </p>
          <p className="mt-2 text-[14px] text-text-secondary">
            {es ? 'Total a cobrar' : 'Amount due'}
          </p>
        </div>
        <div className="mt-8 space-y-3 text-[14px]">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-text-secondary">
              {es ? 'Efectivo recibido' : 'Cash received'}
            </span>
            <span className="tabular-nums text-text-primary">{formatMoney(cash, locale)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-text-secondary">{es ? 'Cambio' : 'Change'}</span>
            <span className="tabular-nums text-text-primary">{formatMoney(change, locale)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-text-secondary">{es ? 'Caja abierta' : 'Register opened'}</span>
            <span className="text-text-primary">08:00</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[260px] flex-col justify-between">
      <div>
        <p className="text-[32px] font-medium tabular-nums text-text-primary md:text-[40px]">
          {money}
        </p>
        <p className="mt-2 text-[14px] text-text-secondary">
          {es ? 'Venta #2026-1148 · 12:42' : 'Sale #2026-1148 · 12:42'}
        </p>
      </div>
      <div className="mt-8 grid gap-3 text-[14px] text-success sm:grid-cols-3">
        <span>{es ? 'Venta confirmada' : 'Sale confirmed'}</span>
        <span>{es ? 'Inventario actualizado' : 'Inventory updated'}</span>
        <span>{es ? 'Caja conciliada' : 'Cash reconciled'}</span>
      </div>
    </div>
  );
}

function WorkflowSection({ locale, amount }: { locale: Locale; amount: string }) {
  const es = locale === 'es';
  const [activeStep, setActiveStep] = useState(0);
  const { cash } = getDemoAmounts(amount);
  const steps = [
    {
      title: es ? 'Registra el producto' : 'Register the item',
      hint: es ? '3 und · SKU-0142' : '3 units · SKU-0142',
      kind: 'cart' as const,
    },
    {
      title: es ? 'Elige cómo cobrar' : 'Choose payment',
      hint: `${es ? 'Efectivo' : 'Cash'} · ${formatMoney(cash, locale)}`,
      kind: 'payment' as const,
    },
    {
      title: es ? 'Queda todo escrito' : 'Everything is recorded',
      hint: es ? 'Comprobante · 12:42' : 'Receipt · 12:42',
      kind: 'receipt' as const,
    },
  ];
  const active = steps[activeStep];

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(
      () => setActiveStep((current) => (current + 1) % steps.length),
      4500,
    );
    return () => window.clearTimeout(timer);
  }, [activeStep, steps.length]);

  return (
    <section id="workflow" className="bg-canvas-elevated px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <h2 className="font-brand text-[36px] font-bold leading-[1.1] tracking-tight text-text-primary md:text-[48px]">
              {es ? 'Tres pasos, una venta' : 'Three steps, one sale'}
            </h2>
            <p className="mt-5 max-w-[38ch] text-[18px] leading-normal text-text-secondary">
              {es
                ? 'Sigue una sola operación desde el producto hasta el comprobante.'
                : 'Follow one operation from the item to the receipt.'}
            </p>
            <div className="mt-10 space-y-2">
              {steps.map((step, index) => (
                <button
                  key={step.kind}
                  type="button"
                  onClick={() => setActiveStep(index)}
                  aria-pressed={activeStep === index}
                  className={`flex min-h-[44px] w-full items-center gap-4 px-3 text-left transition-colors duration-150 ${
                    activeStep === index
                      ? 'bg-surface text-text-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span
                    className={`flex size-8 shrink-0 items-center justify-center text-[14px] font-medium tabular-nums ${
                      activeStep === index
                        ? 'bg-accent text-on-accent'
                        : 'bg-surface text-text-secondary'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span>
                    <span className="block text-[16px] font-medium">{step.title}</span>
                    <span className="mt-1 block text-[14px] text-text-secondary">{step.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="md:col-span-7 md:col-start-6">
            <div className="bg-border-light p-px">
              <div data-ui className="bg-canvas px-6 py-6 md:px-8 md:py-8">
                <div aria-hidden="true" className="flex gap-2">
                  {steps.map((step, index) => (
                    <span
                      key={step.kind}
                      className={`h-[3px] flex-1 transition-colors duration-300 ${
                        index === activeStep ? 'bg-accent' : 'bg-border-light'
                      }`}
                    />
                  ))}
                </div>
                <div key={active.kind} className="step-enter mt-8">
                  <OperationPreview kind={active.kind} locale={locale} amount={amount} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function OperationBenefitsSection({
  locale,
  amount,
  setAmount,
}: {
  locale: Locale;
  amount: string;
  setAmount: (value: string) => void;
}) {
  const es = locale === 'es';
  const benefits = [
    {
      label: es ? 'Cobrar' : 'Collect',
      textEs: 'El pago queda registrado con monto y método.',
      textEn: 'The payment is recorded with amount and method.',
    },
    {
      label: es ? 'Descontar stock' : 'Reduce stock',
      textEs: 'El inventario baja al confirmar la venta.',
      textEn: 'Inventory drops when the sale is confirmed.',
    },
    {
      label: es ? 'Emitir comprobante' : 'Issue receipt',
      textEs: 'El recibo o factura queda ligado a la misma operación.',
      textEn: 'The receipt or invoice stays linked to the same operation.',
    },
  ];

  return (
    <section className="bg-canvas px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-5">
            <h2 className="font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es ? 'Una venta, tres consecuencias' : 'One sale, three outcomes'}
            </h2>
            <p className="mt-5 max-w-[42ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'Cobrar, descontar stock y emitir el comprobante en la misma operación.'
                : 'Collect payment, reduce stock and issue the receipt in the same operation.'}
            </p>
            <div data-ui className="mt-10 bg-surface px-5 py-5">
              <p
                aria-live="polite"
                className="text-[32px] font-medium tabular-nums text-text-primary md:text-[40px]"
              >
                {formatMoney(readAmount(amount), locale)}
              </p>
              <label htmlFor="benefit-amount" className="sr-only">
                {es ? 'Monto de ejemplo' : 'Example amount'}
              </label>
              <input
                id="benefit-amount"
                type="range"
                min="0"
                max="500"
                step="0.5"
                value={Math.min(readAmount(amount), 500)}
                onChange={(event) => setAmount(event.target.value)}
                className="mt-6 w-full accent-accent"
              />
              <p className="mt-3 text-[14px] text-text-secondary">
                {es
                  ? 'Ajusta el monto para ver la operación.'
                  : 'Adjust the amount to preview the operation.'}
              </p>
            </div>
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <div className="space-y-4">
              {benefits.map((benefit, index) => (
                <Reveal
                  key={benefit.label}
                  delay={index * 60}
                  className="bg-surface px-5 py-5 md:px-6 md:py-6"
                >
                  <div className="flex items-baseline justify-between gap-6">
                    <p className="font-brand text-[20px] font-bold text-text-primary">
                      {benefit.label}
                    </p>
                    <span className="text-[14px] text-accent">{index + 1}</span>
                  </div>
                  <p className="mt-3 max-w-[46ch] text-[16px] leading-normal text-text-primary">
                    {es ? benefit.textEs : benefit.textEn}
                  </p>
                </Reveal>
              ))}
            </div>
            <p className="mt-8 max-w-[46ch] text-[14px] leading-normal text-text-secondary">
              {es
                ? 'Cada movimiento queda asociado a la operación que lo originó.'
                : 'Every movement stays linked to the operation that caused it.'}
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function ModulesSection({ locale, onNav }: { locale: Locale; onNav: (href: string) => void }) {
  const es = locale === 'es';
  const [activeId, setActiveId] = useState(MODULE_BLOCKS[0]?.id ?? '');
  const active = MODULE_BLOCKS.find((block) => block.id === activeId) ?? MODULE_BLOCKS[0];

  return (
    <section id="modules" className="bg-canvas px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <p className="text-[14px] font-medium text-text-secondary">
              {es ? 'Módulos' : 'Modules'}
            </p>
            <h2 className="mt-3 font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es ? 'Del proceso manual al control real' : 'From manual process to real control'}
            </h2>
            <p className="mt-5 max-w-[40ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'Elige el área que te duele hoy y mira cómo Atrio cubre ese proceso cuando el sistema entre en operación.'
                : 'Pick the area that hurts today and see how Atrio covers that process when the system is in place.'}
            </p>

            <div className="mt-8 space-y-2" role="tablist" aria-label={es ? 'Módulos' : 'Modules'}>
              {MODULE_BLOCKS.map((block) => {
                const selected = block.id === active.id;
                return (
                  <button
                    key={block.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveId(block.id)}
                    className={`flex min-h-[52px] w-full items-center justify-between px-4 text-left transition-colors duration-150 ${
                      selected
                        ? 'bg-surface text-text-primary'
                        : 'bg-transparent text-text-secondary hover:bg-surface/60 hover:text-text-primary'
                    }`}
                  >
                    <span className="font-brand text-[17px] font-bold">
                      {es ? block.es : block.en}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`text-[18px] ${selected ? 'text-accent' : 'text-text-muted'}`}
                    >
                      →
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-8">
            <div className="bg-border-light p-px">
              <div className="relative aspect-[16/10] overflow-hidden bg-canvas">
                <img
                  src={active.manualImage}
                  alt={
                    es
                      ? `Proceso manual de ${active.es.toLowerCase()}`
                      : `Manual ${active.en.toLowerCase()} process`
                  }
                  className="absolute inset-0 h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-canvas/75 via-canvas/20 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 top-[18%] md:left-[18%]">
                  <div className="relative h-full border-l border-t border-border-light bg-canvas shadow-[0_20px_60px_rgba(0,0,0,0.18)]">
                    <div className="flex items-center justify-between border-b border-border-light bg-surface/95 px-4 py-3">
                      <p className="font-brand text-[14px] font-bold text-text-primary">
                        Atrio ERP
                      </p>
                      <span className="text-[12px] text-text-muted">
                        {es ? 'Vista previa' : 'Preview'}
                      </span>
                    </div>
                    <div className="relative h-[calc(100%-45px)]">
                      <img
                        src={active.manualImage}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                      <img
                        src="/img/captura-sistema.png"
                        alt={es ? `Vista de ${active.es} en Atrio` : `${active.en} view in Atrio`}
                        className="absolute inset-0 h-full w-full object-contain object-top"
                        style={{
                          maskImage:
                            'linear-gradient(to top, black 40%, rgba(0,0,0,0.7) 70%, transparent 100%)',
                          WebkitMaskImage:
                            'linear-gradient(to top, black 40%, rgba(0,0,0,0.7) 70%, transparent 100%)',
                        }}
                        loading="lazy"
                        decoding="async"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-canvas/55 via-transparent to-transparent"
                      />
                      <div className="absolute inset-x-0 bottom-0 px-5 pb-5 pt-16">
                        <p className="font-brand text-[22px] font-bold text-text-primary md:text-[28px]">
                          {es ? active.es : active.en}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="absolute left-4 top-4 bg-canvas/85 px-3 py-2 text-[12px] font-medium text-text-secondary backdrop-blur-sm">
                  {es ? 'Proceso manual' : 'Manual process'}
                </div>
                <div className="absolute bottom-4 right-4 bg-accent px-3 py-2 text-[12px] font-medium text-on-accent">
                  {es ? 'Con Atrio' : 'With Atrio'}
                </div>
              </div>
            </div>

            <div className="mt-6 bg-surface px-6 py-6">
              <p className="text-[14px] font-medium text-accent">
                {es ? 'Dolor que resuelve' : 'Pain it solves'}
              </p>
              <p className="mt-3 max-w-[62ch] font-brand text-[22px] font-bold leading-[1.3] text-text-primary md:text-[28px]">
                {es ? active.painEs : active.painEn}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex justify-end">
          <a
            href="#contact"
            onClick={(event) => {
              event.preventDefault();
              onNav('#contact');
            }}
            className="inline-flex min-h-[44px] w-fit items-center text-[15px] font-medium text-text-primary underline-offset-4 transition-colors duration-150 hover:text-accent hover:underline"
          >
            {es ? 'Consultar por módulos' : 'Ask about modules'}
          </a>
        </div>
      </Reveal>
    </section>
  );
}

function IndustriesSection({ locale, onNav }: { locale: Locale; onNav: (href: string) => void }) {
  const es = locale === 'es';
  return (
    <section id="industries" className="bg-surface px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <p className="text-[14px] font-medium text-text-secondary">
              {es ? 'Industrias' : 'Industries'}
            </p>
            <h2 className="mt-3 font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es
                ? 'Hecho para negocios que venden, elaboran o prestan servicios'
                : 'Built for businesses that sell, make, or provide services'}
            </h2>
            <p className="mt-5 max-w-[40ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'Atrio se adapta a operaciones de mostrador: productos, insumos, elaboración ligera y servicios en un mismo flujo.'
                : 'Atrio adapts to counter operations: products, inputs, light production, and services in one flow.'}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:col-span-8 xl:grid-cols-3">
            {INDUSTRIES.map((industry, index) => (
              <Reveal key={industry.es} delay={index * 50} className="overflow-hidden bg-canvas">
                <img
                  src={industry.image}
                  alt={es ? industry.es : industry.en}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="px-5 py-5">
                  <h3 className="font-brand text-[18px] font-bold text-text-primary">
                    {es ? industry.es : industry.en}
                  </h3>
                  <p className="mt-2 text-[14px] leading-normal text-text-secondary">
                    {es ? industry.detailEs : industry.detailEn}
                  </p>
                  <ul className="mt-4 space-y-2">
                    {(es ? industry.bulletsEs : industry.bulletsEn).map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-2 text-[14px] leading-normal text-text-primary"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1 shrink-0 rounded-full bg-accent"
                        />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-4 border-t border-border-light pt-8 md:flex-row md:items-center md:justify-between">
          <p className="max-w-[60ch] text-[15px] leading-normal text-text-secondary">
            {es
              ? '¿Tu rubro no aparece? Si vendes en mostrador, compras insumos, elaboras o prestas servicios, conversemos.'
              : "Don't see your business? If you sell at a counter, buy inputs, make products, or provide services, let's talk."}
          </p>
          <a
            href="#contact"
            onClick={(event) => {
              event.preventDefault();
              onNav('#contact');
            }}
            className="inline-flex min-h-[44px] w-fit items-center text-[15px] font-medium text-text-primary underline-offset-4 transition-colors duration-150 hover:text-accent hover:underline"
          >
            {es ? 'Hablar sobre mi operación' : 'Talk about my operation'}
          </a>
        </div>
      </Reveal>
    </section>
  );
}

function ExampleDashboardSection({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  return (
    <section className="bg-canvas px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <h2 className="font-brand text-[36px] font-bold leading-[1.1] tracking-tight text-text-primary md:text-[48px]">
              {es ? 'Visibilidad para decidir' : 'Visibility to decide'}
            </h2>
            <p className="mt-5 max-w-[38ch] text-[18px] leading-normal text-text-secondary">
              {es
                ? 'Ventas, caja, productos y stock en una vista clara para el día a día.'
                : 'Sales, cash, products, and stock in a clear view for daily operations.'}
            </p>
            <ul className="mt-8 space-y-3 text-[15px] text-text-primary">
              {[
                es
                  ? 'Tendencia de ventas y productos con movimiento'
                  : 'Sales trend and moving products',
                es
                  ? 'Alertas de stock bajo y actividad reciente'
                  : 'Low-stock alerts and recent activity',
                es
                  ? 'Indicadores conectados a la operación real'
                  : 'Indicators connected to real operations',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1 shrink-0 rounded-full bg-accent"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-8">
            <div className="bg-canvas">
              <img
                src="/img/captura-sistema.png"
                alt={es ? 'Vista del dashboard de Atrio ERP' : 'Atrio ERP dashboard view'}
                className="block aspect-[16/10] w-full object-contain object-top"
                style={{
                  maskImage:
                    'linear-gradient(to bottom, black 55%, rgba(0,0,0,0.4) 82%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, black 55%, rgba(0,0,0,0.4) 82%, transparent 100%)',
                }}
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function AccessSection({ locale, onNav }: { locale: Locale; onNav: (href: string) => void }) {
  const es = locale === 'es';
  const items = [
    {
      title: es ? 'Alcance de operación' : 'Operational scope',
      detail: es
        ? 'Productos, servicios, inventario, caja, compras y reportes según lo que tu operación necesite.'
        : 'Products, services, inventory, cash, purchasing, and reports based on what your operation needs.',
    },
    {
      title: es ? 'Estructura del negocio' : 'Business structure',
      detail: es
        ? 'Usuarios, sucursales, almacenes y flujos de trabajo según la forma en que operas.'
        : 'Users, branches, warehouses, and workflows based on how you operate.',
    },
    {
      title: es ? 'Acompañamiento' : 'Support',
      detail: es
        ? 'Implementación, migración y soporte se definen según el alcance y el país de operación.'
        : 'Implementation, migration, and support are defined based on scope and country of operation.',
    },
  ];

  return (
    <section id="access" className="bg-canvas-elevated px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <h2 className="font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es
                ? 'Un modelo que se adapta a tu operación'
                : 'A model that adapts to your operation'}
            </h2>
            <p className="mt-5 max-w-[40ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'El modelo comercial está en definición. Por ahora, el mejor siguiente paso es contarnos cómo trabajas y qué necesitas controlar.'
                : 'The commercial model is being defined. For now, the best next step is to tell us how you work and what you need to control.'}
            </p>
            <a
              href="#contact"
              onClick={(event) => {
                event.preventDefault();
                onNav('#contact');
              }}
              className="mt-8 inline-flex h-[44px] items-center justify-center bg-accent px-6 text-[16px] font-medium text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-[0.98]"
            >
              {es ? 'Cuéntanos tu operación' : 'Tell us about your operation'}
            </a>
          </div>
          <div className="grid gap-4 md:col-span-7 md:col-start-6">
            {items.map((item, index) => (
              <Reveal key={item.title} delay={index * 60} className="bg-canvas px-6 py-6">
                <p className="font-brand text-[20px] font-bold text-text-primary">{item.title}</p>
                <p className="mt-3 max-w-[56ch] text-[15px] leading-normal text-text-secondary">
                  {item.detail}
                </p>
              </Reveal>
            ))}
            <p className="pt-2 text-[14px] leading-normal text-text-muted">
              {es
                ? 'Sin precios públicos por ahora. Te responderemos con una propuesta alineada a tu operación y país.'
                : 'No public pricing for now. We will respond with a proposal aligned to your operation and country.'}
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function FaqSection({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  return (
    <section id="faq" className="bg-surface px-6 py-[16svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-4">
            <span aria-hidden="true" className="mb-6 block h-1 w-10 bg-accent" />
            <h2 className="font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:text-[32px]">
              {es ? 'Preguntas frecuentes' : 'Frequently asked questions'}
            </h2>
            <p className="mt-5 max-w-[36ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'Respuestas claras sobre alcance, países y operación. Si tu caso es específico, escríbenos.'
                : 'Clear answers about scope, countries, and operations. If your case is specific, contact us.'}
            </p>
          </div>
          <div className="md:col-span-7 md:col-start-6">
            <div className="space-y-3">
              {FAQS.map((faq, index) => (
                <Reveal key={faq.qEs} delay={index * 40}>
                  <details className="group bg-canvas px-5 py-4">
                    <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 text-left font-brand text-[17px] font-bold text-text-primary focus-visible:ring-2 focus-visible:ring-focus">
                      <span>{es ? faq.qEs : faq.qEn}</span>
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-[20px] leading-none text-text-secondary transition-transform duration-150 group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="pb-2 pr-8 text-[15px] leading-normal text-text-secondary">
                      {es ? faq.aEs : faq.aEn}
                    </p>
                  </details>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function ContactSection({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const [form, setForm] = useState({ name: '', email: '', company: '', message: '' });
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const sentTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingRef = useRef(false);
  const supportHint = es ? 'o escribe a support@atrioerp.com.' : 'or email support@atrioerp.com.';

  useEffect(
    () => () => {
      if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
    },
    [],
  );

  const updateField = useCallback((field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError('');
    setSent(false);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (submittingRef.current) return;
      submittingRef.current = true;
      setError('');
      setSent(false);
      setSubmitting(true);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch('/api/v1/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
          signal: controller.signal,
        });
        if (response.ok) {
          if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
          setSent(true);
          setForm({ name: '', email: '', company: '', message: '' });
          sentTimeoutRef.current = setTimeout(() => setSent(false), 4000);
        } else if (response.status === 400) {
          setError(
            es
              ? `No pudimos entender los datos. Revisa el mensaje e inténtalo de nuevo ${supportHint}`
              : `We could not read the details. Check the message and try again ${supportHint}`,
          );
        } else if (response.status === 429) {
          setError(
            es
              ? `Recibimos muchas solicitudes. Espera un momento e inténtalo de nuevo ${supportHint}`
              : `We are receiving many requests. Wait a moment and try again ${supportHint}`,
          );
        } else {
          setError(
            es
              ? `No pudimos enviar tu mensaje. Inténtalo de nuevo ${supportHint}`
              : `We could not send your message. Try again ${supportHint}`,
          );
        }
      } catch (caught) {
        setError(
          caught instanceof DOMException && caught.name === 'AbortError'
            ? es
              ? `La solicitud tardó demasiado. Inténtalo de nuevo ${supportHint}`
              : `The request timed out. Try again ${supportHint}`
            : es
              ? `No pudimos conectar con el servidor. Revisa tu conexión ${supportHint}`
              : `We could not connect to the server. Check your connection ${supportHint}`,
        );
      } finally {
        clearTimeout(timeout);
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [form, es, supportHint],
  );

  const inputClass =
    'h-[52px] w-full bg-canvas px-4 text-[16px] text-text-primary outline-none transition-colors duration-150 placeholder:text-text-muted focus-visible:ring-2 focus-visible:ring-focus';

  return (
    <section id="contact" className="bg-canvas px-6 pb-[14svh] pt-[10svh] md:px-10">
      <Reveal>
        <div className="relative mx-auto max-w-[1040px] bg-surface px-6 py-12 md:px-10 md:py-14">
          <span
            aria-hidden="true"
            className="absolute left-[46%] top-0 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-canvas md:block"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-[46%] hidden h-7 w-7 -translate-x-1/2 translate-y-1/2 rounded-full bg-canvas md:block"
          />
          <span
            aria-hidden="true"
            className="absolute left-[46%] top-7 hidden h-[calc(100%-3.5rem)] w-0 border-l-[3px] border-dotted border-canvas md:block"
          />
          <div className="grid gap-10 md:grid-cols-2 md:gap-12">
            <div className="flex flex-col justify-between">
              <h2 className="max-w-[14ch] font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:max-w-none md:text-[32px]">
                {es ? 'Hablemos de tu operación' : 'Tell us about your operation'}
              </h2>
              <p className="text-[16px] leading-normal text-text-primary">
                {es
                  ? 'Cuéntanos qué vendes, si compras insumos, elaboras o prestas servicios. También puedes escribirnos a '
                  : 'Tell us what you sell, whether you buy inputs, make products, or provide services. You can also email '}
                <a
                  href="mailto:support@atrioerp.com"
                  className="underline underline-offset-4 transition-colors duration-150 hover:text-accent"
                >
                  support@atrioerp.com
                </a>
                .
              </p>
              <p className="mt-4 text-[14px] leading-normal text-text-secondary">
                {es
                  ? 'El modelo comercial está en definición. Usaremos tu mensaje para entender tu caso y responderte con el siguiente paso adecuado.'
                  : 'The commercial model is being defined. We will use your message to understand your case and respond with the right next step.'}
              </p>
              <span
                aria-hidden="true"
                className="send-illustration mt-4 block h-[160px] w-[240px] text-text-secondary"
              />
            </div>

            <form onSubmit={handleSubmit} aria-busy={submitting} className="space-y-4">
              <div>
                <label
                  htmlFor="contact-name"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Tu nombre' : 'Your name'}
                </label>
                <input
                  id="contact-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className={inputClass}
                  placeholder={es ? 'Ana Pérez' : 'Ana Perez'}
                />
              </div>
              <div>
                <label
                  htmlFor="contact-email"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Correo electrónico' : 'Email'}
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  inputMode="email"
                  value={form.email}
                  onChange={(event) => updateField('email', event.target.value)}
                  className={inputClass}
                  placeholder={es ? 'ana@tienda.com' : 'ana@store.com'}
                />
              </div>
              <div>
                <label
                  htmlFor="contact-company"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Nombre de la empresa' : 'Company name'}
                </label>
                <input
                  id="contact-company"
                  required
                  maxLength={120}
                  autoComplete="organization"
                  value={form.company}
                  onChange={(event) => updateField('company', event.target.value)}
                  className={inputClass}
                  placeholder="Tienda Ana"
                />
              </div>
              <div>
                <label
                  htmlFor="contact-message"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Tu mensaje' : 'Your message'}
                </label>
                <textarea
                  id="contact-message"
                  rows={3}
                  required
                  maxLength={2000}
                  aria-describedby="contact-message-hint"
                  value={form.message}
                  onChange={(event) => updateField('message', event.target.value)}
                  className={`${inputClass} h-auto resize-none py-3`}
                  placeholder={
                    es
                      ? 'Ej.: vendo en mostrador, manejo insumos y quiero controlar caja e inventario.'
                      : 'E.g.: I sell at a counter, manage inputs, and want to control cash and inventory.'
                  }
                />
                <p id="contact-message-hint" className="sr-only">
                  {es ? 'Máximo 2000 caracteres.' : 'Up to 2,000 characters.'}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex h-[56px] w-full items-center justify-center gap-2 bg-accent text-[16px] font-medium text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  es ? (
                    'Enviando…'
                  ) : (
                    'Sending…'
                  )
                ) : sent ? (
                  es ? (
                    'Enviado'
                  ) : (
                    'Sent'
                  )
                ) : (
                  <>
                    {es ? 'Enviar mensaje' : 'Send message'}
                    <Send size={16} aria-hidden="true" />
                  </>
                )}
              </button>
              {(sent || error) && (
                <p
                  id="contact-status"
                  role={error ? 'alert' : 'status'}
                  aria-live="polite"
                  aria-atomic="true"
                  className="text-[14px] text-text-secondary"
                >
                  {error || (es ? 'Mensaje enviado.' : 'Message sent.')}
                </p>
              )}
            </form>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function ConsentSwitch({
  checked,
  disabled = false,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-end ${
        disabled ? 'cursor-not-allowed opacity-70' : ''
      }`}
    >
      <span
        className={`flex h-6 w-11 items-center p-[3px] ${
          checked ? 'bg-accent' : 'bg-border-light'
        }`}
      >
        <span
          className={`size-[18px] bg-canvas transition-transform duration-150 ${
            checked ? 'translate-x-5' : ''
          }`}
        />
      </span>
    </button>
  );
}

function CookieBanner({
  locale,
  onLegal,
  onDismiss,
}: {
  locale: Locale;
  onLegal: (kind: LegalKind) => void;
  onDismiss: () => void;
}) {
  const es = locale === 'es';
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  const save = (values: { analytics: boolean; marketing: boolean }) => {
    try {
      window.localStorage.setItem(
        COOKIE_CONSENT_KEY,
        JSON.stringify({ essential: true, ...values, savedAt: new Date().toISOString() }),
      );
    } catch {}
    onDismiss();
  };

  const legalClass =
    'inline-flex min-h-[44px] items-center text-[14px] text-text-secondary transition-colors hover:text-accent';
  const actionClass =
    'inline-flex min-h-[44px] items-center bg-surface px-3 text-[14px] text-text-primary transition-colors hover:text-accent';

  return (
    <aside
      aria-label={es ? 'Preferencias de cookies' : 'Cookie preferences'}
      className="fixed inset-x-0 top-[81px] z-[70] max-h-[140px] overflow-y-auto bg-canvas/95"
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-6 py-2 md:flex-row md:items-center md:justify-between md:gap-6 md:px-10">
        <div className="flex items-center gap-6">
          <p className="font-brand text-[16px] font-bold text-text-primary">
            {es ? 'Preferencias de cookies' : 'Cookie preferences'}
          </p>
          <div className="hidden flex-wrap gap-x-4 md:flex">
            <button type="button" onClick={() => onLegal('terms')} className={legalClass}>
              {es ? 'Términos y condiciones' : 'Terms and conditions'}
            </button>
            <button type="button" onClick={() => onLegal('privacy')} className={legalClass}>
              {es ? 'Política de privacidad' : 'Privacy policy'}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2 md:min-w-[600px] md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">
                {es ? 'Esenciales' : 'Essential'}
              </span>
              <ConsentSwitch
                checked
                disabled
                label={es ? 'Cookies esenciales siempre activas' : 'Essential cookies always on'}
                onChange={() => undefined}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">
                {es ? 'Analíticas' : 'Analytics'}
              </span>
              <ConsentSwitch
                checked={analytics}
                label={es ? 'Cookies analíticas' : 'Analytics cookies'}
                onChange={setAnalytics}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">
                {es ? 'Marketing' : 'Marketing'}
              </span>
              <ConsentSwitch
                checked={marketing}
                label={es ? 'Cookies de marketing' : 'Marketing cookies'}
                onChange={setMarketing}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => save({ analytics: true, marketing: true })}
              className="inline-flex min-h-[44px] items-center bg-accent px-3 text-[14px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
            >
              <span className="md:hidden">{es ? 'Aceptar' : 'Accept'}</span>
              <span className="hidden md:inline">{es ? 'Aceptar todo' : 'Accept all'}</span>
            </button>
            <button
              type="button"
              onClick={() => save({ analytics: false, marketing: false })}
              className={actionClass}
            >
              <span className="md:hidden">{es ? 'Rechazar' : 'Reject'}</span>
              <span className="hidden md:inline">
                {es ? 'Rechazar opcionales' : 'Reject optional'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => save({ analytics, marketing })}
              className={actionClass}
            >
              <span className="md:hidden">{es ? 'Guardar' : 'Save'}</span>
              <span className="hidden md:inline">
                {es ? 'Guardar selección' : 'Save selection'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function LegalDialog({
  kind,
  locale,
  onClose,
}: {
  kind: LegalKind;
  locale: Locale;
  onClose: () => void;
}) {
  const es = locale === 'es';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const content =
    kind === 'terms'
      ? {
          title: es ? 'Términos y condiciones' : 'Terms and conditions',
          body: es
            ? 'Esta página presenta información general de Atrio ERP. El acceso y uso del servicio se rige por los términos acordados con Odalx al momento de la contratación. Para información completa, escribe a support@atrioerp.com.'
            : 'This page presents general information about Atrio ERP. Access to and use of the service are governed by the terms agreed with Odalx at the time of contracting. For complete information, write to support@atrioerp.com.',
        }
      : {
          title: es ? 'Política de privacidad' : 'Privacy policy',
          body: es
            ? 'Esta página no activa analítica o marketing sin tu consentimiento. Las cookies esenciales conservan únicamente tus preferencias de idioma, tema y privacidad en este navegador. Para la política completa, escribe a support@atrioerp.com.'
            : 'This page does not enable analytics or marketing without your consent. Essential cookies only keep your language, theme, and privacy preferences in this browser. For the full policy, write to support@atrioerp.com.',
        };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-4 md:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-dialog-title"
        className="w-full max-w-[640px] bg-surface p-6 md:p-8"
      >
        <div className="flex items-start justify-between gap-6">
          <h2
            id="legal-dialog-title"
            className="font-brand text-[28px] font-bold leading-tight text-text-primary"
          >
            {content.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={es ? 'Cerrar' : 'Close'}
            autoFocus
            className="inline-flex size-[44px] shrink-0 items-center justify-center text-text-secondary transition-colors hover:text-accent"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-6 text-[16px] leading-relaxed text-text-secondary">{content.body}</p>
      </div>
    </div>
  );
}

function Footer({
  locale,
  onNav,
  onLegal,
}: {
  locale: Locale;
  onNav: (href: string) => void;
  onLegal: (kind: LegalKind) => void;
}) {
  const es = locale === 'es';
  const linkClass =
    'inline-flex min-h-[44px] items-center text-[16px] text-text-secondary transition-colors duration-150 hover:text-accent';
  const explore = [
    { href: '#modules', es: 'Capacidades', en: 'Capabilities' },
    { href: '#workflow', es: 'Flujo', en: 'Workflow' },
    { href: '#industries', es: 'Industrias', en: 'Industries' },
    { href: '#faq', es: 'Preguntas', en: 'FAQ' },
  ];

  return (
    <footer className="bg-surface px-6 pb-10 pt-[12svh] md:px-10">
      <Reveal>
        <div className="grid gap-12 md:grid-cols-12 md:gap-6">
          <div className="md:col-span-5">
            <BrandLockup />
            <p className="mt-6 max-w-[36ch] text-[16px] leading-normal text-text-secondary">
              {es
                ? 'ERP para mostrador: caja, inventario, productos y servicios en una sola operación.'
                : 'Counter ERP: till, inventory, products, and services in one operation.'}
            </p>
          </div>
          <nav aria-label={es ? 'Explorar' : 'Explore'} className="md:col-span-3 md:col-start-7">
            <p className="font-brand text-[16px] font-bold text-text-primary">
              {es ? 'Explorar' : 'Explore'}
            </p>
            <ul className="mt-5 space-y-1">
              {explore.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={(event) => {
                      event.preventDefault();
                      onNav(link.href);
                    }}
                    className={linkClass}
                  >
                    {es ? link.es : link.en}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={es ? 'Acceso' : 'Access'} className="md:col-span-3 md:col-start-10">
            <p className="font-brand text-[16px] font-bold text-text-primary">
              {es ? 'Acceso' : 'Access'}
            </p>
            <ul className="mt-5 space-y-1">
              <li>
                <a
                  href="#contact"
                  onClick={(event) => {
                    event.preventDefault();
                    onNav('#contact');
                  }}
                  className={linkClass}
                >
                  {es ? 'Contacto' : 'Contact'}
                </a>
              </li>
              <li>
                <Link to="/login" className={linkClass}>
                  {es ? 'Iniciar sesión' : 'Sign in'}
                </Link>
              </li>
              <li>
                <a href="mailto:support@atrioerp.com" className={linkClass}>
                  {es ? 'Soporte' : 'Support'}
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="mt-16 bg-border-light p-px">
          <div className="bg-surface" />
        </div>
        <div className="mt-6 flex flex-col gap-3 text-[14px] text-text-secondary md:flex-row md:items-center md:justify-between">
          <span>© {new Date().getFullYear()} Odalx</span>
          <div className="flex flex-wrap gap-x-6">
            <button
              type="button"
              onClick={() => onLegal('terms')}
              className="inline-flex min-h-[44px] items-center transition-colors hover:text-accent"
            >
              {es ? 'Términos y condiciones' : 'Terms and conditions'}
            </button>
            <button
              type="button"
              onClick={() => onLegal('privacy')}
              className="inline-flex min-h-[44px] items-center transition-colors hover:text-accent"
            >
              {es ? 'Política de privacidad' : 'Privacy policy'}
            </button>
          </div>
          <span>{es ? 'Atrio ERP para mostrador' : 'Atrio ERP for the counter'}</span>
        </div>
      </Reveal>
    </footer>
  );
}

export function LandingPage() {
  const { locale, setLocale } = useLocale();
  const { mode, setMode } = useThemeStore();
  const [amount, setAmount] = useState('24.50');
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [cookiesVisible, setCookiesVisible] = useState(() => !hasCookieConsent());

  useEffect(() => {
    if (!legal) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [legal]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'auto';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const scrollToHash = useCallback((hash: string) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector(hash)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      if (window.location.hash) {
        scrollToHash(window.location.hash);
        return;
      }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    };
    syncFromUrl();
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, [scrollToHash]);

  const onNav = useCallback(
    (href: string) => {
      if (window.location.hash !== href) window.history.pushState(null, '', href);
      scrollToHash(href);
    },
    [scrollToHash],
  );
  const closeLegal = useCallback(() => setLegal(null), []);
  const dismissCookies = useCallback(() => setCookiesVisible(false), []);

  return (
    <div className="min-h-[100svh] bg-canvas font-sans text-text-primary antialiased">
      <style>{`
        section[id] { scroll-margin-top: 24px; }
        .send-illustration {
          background: currentColor;
          -webkit-mask: url('/img/send.svg') center / contain no-repeat;
          mask: url('/img/send.svg') center / contain no-repeat;
        }
        .reveal { opacity: 0; transform: translateY(18px); transition: opacity 600ms ease, transform 600ms ease; }
        .reveal.is-visible { opacity: 1; transform: none; }
        .step-enter { animation: step-enter 320ms ease both; }
        @keyframes step-enter {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: none; }
        }
        .chart-bar { animation: chart-grow-y 500ms ease both; }
        .chart-bar-x { animation: chart-grow-x 500ms ease both; }
        @keyframes chart-grow-y {
          from { transform: scaleY(0); }
          to { transform: scaleY(1); }
        }
        @keyframes chart-grow-x {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .reveal { opacity: 1; transform: none; transition: none; }
          .step-enter,
          .chart-bar,
          .chart-bar-x { animation: none; transform: none; }
        }
      `}</style>
      <a
        href="#landing-main"
        className="sr-only fixed left-4 top-4 z-[60] inline-flex min-h-[44px] items-center bg-text-primary px-4 text-[14px] font-medium text-canvas focus:not-sr-only"
      >
        {locale === 'es' ? 'Saltar al contenido' : 'Skip to content'}
      </a>
      <Header locale={locale} setLocale={setLocale} mode={mode} setMode={setMode} onNav={onNav} />
      <main id="landing-main">
        <Hero locale={locale} onNav={onNav} cookiesVisible={cookiesVisible} />
        <PainPointsSection locale={locale} />
        <FeaturesSection locale={locale} />
        <IndustriesSection locale={locale} onNav={onNav} />
        <ModulesSection locale={locale} onNav={onNav} />
        <WorkflowSection locale={locale} amount={amount} />
        <OperationBenefitsSection locale={locale} amount={amount} setAmount={setAmount} />
        <ExampleDashboardSection locale={locale} />
        <AccessSection locale={locale} onNav={onNav} />
        <FaqSection locale={locale} />
        <ContactSection locale={locale} />
      </main>
      <Footer locale={locale} onNav={onNav} onLegal={setLegal} />
      {cookiesVisible && (
        <CookieBanner locale={locale} onLegal={setLegal} onDismiss={dismissCookies} />
      )}
      {legal && <LegalDialog kind={legal} locale={locale} onClose={closeLegal} />}
    </div>
  );
}
