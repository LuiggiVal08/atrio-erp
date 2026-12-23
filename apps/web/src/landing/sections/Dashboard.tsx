import { Boxes, CreditCard, Package, FileText, Tag, BarChart3, Settings } from 'lucide-react';
import { useState, type ElementType } from 'react';

import type { Locale } from './types';

const BCV_RATE = 36.5;

const stockItems = [
  {
    name: 'Harina de Maíz Precocida 1kg',
    sku: 'AL-1042',
    stock: 8,
    min: 20,
    usd: 1.35,
    status: 'Bajo',
  },
  { name: 'Aceite Vegetal 1L', sku: 'AL-2081', stock: 5, min: 15, usd: 2.8, status: 'Bajo' },
  {
    name: 'Café Molido Premium 500g',
    sku: 'BE-3310',
    stock: 14,
    min: 18,
    usd: 5.5,
    status: 'Moderado',
  },
  {
    name: 'Arroz Blanco Tipo I 1kg',
    sku: 'AL-1019',
    stock: 64,
    min: 25,
    usd: 1.25,
    status: 'Normal',
  },
  {
    name: 'Leche en Polvo Completa 900g',
    sku: 'LA-4402',
    stock: 4,
    min: 12,
    usd: 8.9,
    status: 'Bajo',
  },
  {
    name: 'Azúcar Refinada 1kg',
    sku: 'AL-1120',
    stock: 22,
    min: 20,
    usd: 1.45,
    status: 'Moderado',
  },
  {
    name: 'Detergente en Polvo 1kg',
    sku: 'LI-5011',
    stock: 48,
    min: 15,
    usd: 3.6,
    status: 'Normal',
  },
] as const;

type StockItem = (typeof stockItems)[number];
type Status = StockItem['status'];

const STATUS_BADGE: Record<Status, string> = {
  Bajo: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
  Moderado: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  Normal: 'bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-400',
};

const STATUS_BAR: Record<Status, string> = {
  Bajo: 'bg-rose-500',
  Moderado: 'bg-amber-500',
  Normal: 'bg-emeraldbrand-500',
};

type TabKey = 'Caja' | 'Inventario' | 'Facturación' | 'Productos' | 'Reportes' | 'Configuración';
type FilterKey = 'Todo' | 'Bajo' | 'Moderado' | 'Normal';

const tabs: Array<{
  key: TabKey;
  labelEs: string;
  labelEn: string;
  icon: ElementType;
}> = [
  { key: 'Caja', labelEs: 'Caja', labelEn: 'Cash', icon: CreditCard },
  { key: 'Inventario', labelEs: 'Inventario', labelEn: 'Inventory', icon: Package },
  { key: 'Facturación', labelEs: 'Facturación', labelEn: 'Invoicing', icon: FileText },
  { key: 'Productos', labelEs: 'Productos', labelEn: 'Products', icon: Tag },
  { key: 'Reportes', labelEs: 'Reportes', labelEn: 'Reports', icon: BarChart3 },
  { key: 'Configuración', labelEs: 'Configuración', labelEn: 'Settings', icon: Settings },
];

const FILTER_KEYS: FilterKey[] = ['Todo', 'Bajo', 'Moderado', 'Normal'];

export function Dashboard({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const [activeTab, setActiveTab] = useState<TabKey>('Caja');
  const [filter, setFilter] = useState<FilterKey>('Todo');
  const [orderFeedback, setOrderFeedback] = useState(false);

  const filtered =
    filter === 'Todo' ? stockItems : stockItems.filter((item) => item.status === filter);

  const tabClass = (_t: (typeof tabs)[number], active: boolean) =>
    `sidebar-tab shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl border font-medium transition-colors cursor-pointer ${
      active
        ? 'active bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-300 border-emeraldbrand-500/20 font-semibold'
        : 'border-transparent text-gray-600 dark:text-slate-400 hover:bg-gray-200/60 dark:hover:bg-white/[0.04]'
    }`;

  const handleGenerateOrder = () => {
    setOrderFeedback(true);
    setTimeout(() => setOrderFeedback(false), 2200);
  };

  return (
    <section id="dashboard" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="rounded-3xl border border-gray-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0f1917] shadow-2xl shadow-black/[0.07] dark:shadow-black/60 overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
            {/* Sidebar */}
            <aside className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-gray-200/80 dark:border-white/[0.08] bg-gray-50/70 dark:bg-[#0b1413]/90 p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 px-2 py-1.5 mb-5">
                  <div className="w-7 h-7 rounded-lg bg-emeraldbrand-500/15 border border-emeraldbrand-500/30 flex items-center justify-center text-emeraldbrand-600 dark:text-emeraldbrand-400">
                    <Boxes className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-extrabold tracking-wider text-gray-900 dark:text-white">
                    ATRIO ERP
                  </span>
                </div>
                <nav className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar text-xs">
                  {tabs.map((t) => {
                    const Icon = t.icon;
                    const active = t.key === activeTab;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        data-tab={t.key}
                        onClick={() => setActiveTab(t.key)}
                        className={tabClass(t, active)}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{es ? t.labelEs : t.labelEn}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="hidden lg:block p-3 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0f1917] text-[11px]">
                <p className="text-gray-500 dark:text-slate-400">
                  {es ? 'Tasa oficial BCV' : 'Official BCV rate'}
                </p>
                <p className="text-sm font-extrabold text-emeraldbrand-600 dark:text-emeraldbrand-400 mt-0.5">
                  36.50 Bs. / USD
                </p>
              </div>
            </aside>

            {/* Main Content */}
            <div className="lg:col-span-10 p-5 sm:p-6 space-y-5">
              {/* Dashboard Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-gray-900 dark:text-white">
                      Dashboard
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-300 border border-emeraldbrand-500/20">
                      {activeTab}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    {es ? 'Vista activa: ' : 'Active view: '}
                    <strong className="text-gray-800 dark:text-slate-200">{activeTab}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#10201d] text-gray-700 dark:text-slate-200 hover:border-emeraldbrand-500/40 transition-colors cursor-pointer"
                >
                  {es ? 'Solicitar demo en vivo' : 'Request live demo'}
                </button>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/60 dark:bg-[#0f1917]">
                  <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                    {es ? 'Ventas Hoy' : 'Sales Today'}
                  </p>
                  <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">
                    US$ 1,240
                  </p>
                  <p className="text-[11px] font-semibold text-emeraldbrand-600 dark:text-emeraldbrand-400 mt-1">
                    +12.4% vs. ayer
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/60 dark:bg-[#0f1917]">
                  <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                    {es ? 'Operaciones' : 'Operations'}
                  </p>
                  <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">42</p>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">
                    Ticket prom. US$ 29.52
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/60 dark:bg-[#0f1917]">
                  <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                    {es ? 'Tasa BCV' : 'BCV Rate'}
                  </p>
                  <p className="text-2xl font-extrabold text-emeraldbrand-600 dark:text-emeraldbrand-400 mt-1">
                    36.50 Bs.
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">
                    {es ? 'Sincronizada hoy' : 'Synced today'}
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/60 dark:bg-[#0f1917]">
                  <p className="text-[11px] font-medium text-gray-500 dark:text-slate-400">
                    {es ? 'Stock en Alerta' : 'Low Stock Alert'}
                  </p>
                  <p className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">3</p>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">
                    {es ? 'Requieren reposición' : 'Need restock'}
                  </p>
                </div>
              </div>

              {/* Chart + Suggested Stock Order */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Area Chart */}
                <div className="lg:col-span-8 p-5 rounded-2xl border border-gray-200/80 dark:border-white/[0.08] bg-gray-50/50 dark:bg-[#0f1917]">
                  <div className="flex items-start justify-between gap-2 mb-4">
                    <div>
                      <p className="text-xs font-medium text-gray-500 dark:text-slate-400">
                        {es ? 'Ventas del día' : 'Sales today'}
                      </p>
                      <p className="text-3xl font-black text-gray-900 dark:text-white mt-0.5">
                        99.2%{' '}
                        <span className="text-xs font-medium text-gray-500 dark:text-slate-400">
                          {es ? 'de meta' : 'of goal'}
                        </span>
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emeraldbrand-500/15 text-emeraldbrand-700 dark:text-emeraldbrand-300">
                      {es ? 'En tiempo real' : 'Real time'}
                    </span>
                  </div>
                  <svg
                    className="w-full h-36"
                    viewBox="0 0 600 140"
                    fill="none"
                    preserveAspectRatio="none"
                  >
                    <defs>
                      <linearGradient id="atrioAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.38" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0 112 C60 104 110 92 170 84 C230 76 280 96 340 66 C400 36 470 42 540 22 L600 14 L600 140 L0 140 Z"
                      fill="url(#atrioAreaGrad)"
                    />
                    <path
                      d="M0 112 C60 104 110 92 170 84 C230 76 280 96 340 66 C400 36 470 42 540 22 L600 14"
                      stroke="#10b981"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle cx="540" cy="22" r="5" fill="#10b981" />
                  </svg>
                </div>

                {/* Suggested Order Card */}
                <div className="lg:col-span-4 p-5 rounded-2xl border border-emeraldbrand-500/25 bg-emeraldbrand-50/40 dark:bg-emeraldbrand-500/[0.06] flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-gray-900 dark:text-white">
                        {es ? 'Orden Sugerida' : 'Suggested Order'}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emeraldbrand-500/20 text-emeraldbrand-700 dark:text-emeraldbrand-300">
                        Auto
                      </span>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between text-gray-600 dark:text-slate-300">
                        <span>Harina de Maíz (x12)</span>
                        <span className="font-semibold">US$ 16.20</span>
                      </div>
                      <div className="flex justify-between text-gray-600 dark:text-slate-300">
                        <span>Aceite Vegetal (x10)</span>
                        <span className="font-semibold">US$ 28.00</span>
                      </div>
                      <div className="flex justify-between text-gray-600 dark:text-slate-300">
                        <span>Leche en Polvo (x8)</span>
                        <span className="font-semibold">US$ 71.20</span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="pt-3 border-t border-emeraldbrand-500/20 flex justify-between items-center text-sm font-bold text-gray-900 dark:text-white mb-3">
                      <span>{es ? 'Total estimado' : 'Estimated total'}</span>
                      <span>US$ 115.40</span>
                    </div>
                    <button
                      id="generateOrderBtn"
                      type="button"
                      onClick={handleGenerateOrder}
                      className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${orderFeedback ? 'opacity-90' : ''} bg-gray-900 text-white hover:bg-gray-800 dark:bg-emeraldbrand-500 dark:text-obsidian-950 dark:hover:bg-emeraldbrand-400`}
                    >
                      {orderFeedback
                        ? es
                          ? '✓ Orden #2026-88 generada'
                          : '✓ Order #2026-88 generated'
                        : es
                          ? 'Generar orden'
                          : 'Generate order'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Stock Table */}
              <div className="rounded-2xl border border-gray-200/80 dark:border-white/[0.08] overflow-hidden">
                <div className="px-4 py-3 bg-gray-50/70 dark:bg-[#0f1917] border-b border-gray-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-bold text-gray-900 dark:text-white">
                    {es ? 'Stock y Caja en Tiempo Real' : 'Stock and Cash in Real Time'}
                  </h3>
                  <div className="inline-flex items-center gap-1 p-1 rounded-full bg-gray-200/70 dark:bg-[#0a1413] text-[11px]">
                    {FILTER_KEYS.map((f) => {
                      const active = filter === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          data-filter={f}
                          onClick={() => setFilter(f)}
                          className={`filter-pill px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-white dark:bg-[#16302b] text-gray-900 dark:text-white shadow-sm font-semibold'
                              : 'bg-gray-50/30 dark:bg-[#0f1917] text-gray-600 dark:text-slate-400 font-medium'
                          }`}
                        >
                          {es
                            ? f
                            : f === 'Todo'
                              ? 'All'
                              : f === 'Bajo'
                                ? 'Low'
                                : f === 'Moderado'
                                  ? 'Moderate'
                                  : 'Normal'}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50/50 dark:bg-[#0f1917]/80 text-gray-500 dark:text-slate-400 border-b border-gray-200/70 dark:border-white/[0.06]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">{es ? 'Producto' : 'Product'}</th>
                        <th className="py-2.5 px-4 font-semibold text-center">
                          {es ? 'Stock' : 'Stock'}
                        </th>
                        <th className="py-2.5 px-4 font-semibold text-center">
                          {es ? 'Mín.' : 'Min.'}
                        </th>
                        <th className="py-2.5 px-4 font-semibold w-32">{es ? 'Nivel' : 'Level'}</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Precio USD / Bs.</th>
                        <th className="py-2.5 px-4 font-semibold text-right">
                          {es ? 'Estado' : 'Status'}
                        </th>
                      </tr>
                    </thead>
                    <tbody
                      id="stockTableBody"
                      className="divide-y divide-gray-200/60 dark:divide-white/[0.05]"
                    >
                      {filtered.map((item) => {
                        const bs = (item.usd * BCV_RATE).toFixed(2);
                        const ratio = Math.min(
                          100,
                          Math.round((item.stock / (item.min * 2)) * 100),
                        );
                        const barColor = STATUS_BAR[item.status];
                        const badgeClasses = STATUS_BADGE[item.status];
                        return (
                          <tr
                            key={item.sku}
                            className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02] transition-colors"
                          >
                            <td className="py-3 px-4">
                              <p className="font-semibold text-gray-900 dark:text-white">
                                {item.name}
                              </p>
                              <p className="text-[10px] text-gray-400 dark:text-slate-500">
                                {item.sku}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-center font-semibold text-gray-900 dark:text-white">
                              {item.stock}
                            </td>
                            <td className="py-3 px-4 text-center text-gray-500 dark:text-slate-400">
                              {item.min}
                            </td>
                            <td className="py-3 px-4">
                              <div className="w-full h-1.5 rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barColor}`}
                                  style={{ width: `${ratio}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <span className="font-semibold text-gray-900 dark:text-white">
                                US$ {item.usd.toFixed(2)}
                              </span>
                              <span className="text-[11px] text-gray-500 dark:text-slate-400 block">
                                {bs} Bs.
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badgeClasses}`}
                              >
                                {item.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
