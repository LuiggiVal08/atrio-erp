import {
  TrendingUp,
  Package,
  BarChart3,
  PieChart,
  CalendarDays,
  Flame,
  Wallet,
  Landmark,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Responsive, useContainerWidth } from 'react-grid-layout';
import { verticalCompactor } from 'react-grid-layout/core';

import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { useAuthStore } from '@/core/auth/store';
import { CardSkeleton } from '@/core/components/CardSkeleton';
import { DeferredMount } from '@/core/components/DeferredMount';
import { toastService } from '@/core/services/toast-service';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import { DashboardSectionShell } from '../components/DashboardSectionShell';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { DestinationMixWidget } from '../components/DestinationMixWidget';
import { FinancialSummaryWidget } from '../components/FinancialSummaryWidget';
import { HotProductsWidget } from '../components/HotProductsWidget';
import { KpiCard } from '../components/KpiCard';
import { KpiConfiguratorModal } from '../components/KpiConfiguratorModal';
import { ReportBanner } from '../components/ReportBanner';
import { SalesTrendChart } from '../components/SalesTrendChart';
import { StockOverview } from '../components/StockOverview';
import { TopProductsChart } from '../components/TopProductsChart';
import { WeekCalendarWidget } from '../components/WeekCalendarWidget';
import {
  useDashboardKpiPreference,
  useDashboardSummary,
  useFinancialSummary,
  useSaveDashboardKpis,
} from '../hooks/useDashboard';
import {
  DEFAULT_DASHBOARD_KPIS,
  KPI_CATALOG_BY_ID,
  normalizeDashboardKpis,
  type KpiId,
} from '../lib/dashboard-kpis';
import { DASHBOARD_COLS, kpiGridClassName, toDashboardLayout } from '../lib/dashboard-layout';
import {
  DASHBOARD_SPANS,
  DEFAULT_DASHBOARD_LAYOUT,
  RESPONSIVE_COLS,
  fromResponsiveLayout,
  getResponsiveLayouts,
  sortDashboardLayout,
  useReportsStore,
  type DashboardBreakpoint,
  type DashboardSection,
} from '../store/reports-store';

const sectionLabelKeys: Record<DashboardSection, string> = {
  kpis: 'reports.dashboard.kpis',
  calendar: 'reports.dashboard.calendar',
  trend: 'reports.dashboard.trend',
  products: 'reports.dashboard.topProducts',
  hotProducts: 'reports.dashboard.hotProducts',
  financial: 'reports.dashboard.financial',
  stock: 'reports.dashboard.lowStock',
  destinationMix: 'reports.dashboard.destinationMix',
};

const widthLabelKeys: Record<number, string> = {
  12: 'reports.dashboard.width.full',
  6: 'reports.dashboard.width.half',
  4: 'reports.dashboard.width.third',
  8: 'reports.dashboard.width.twoThirds',
};

function greetingKey(hour: number): string {
  if (hour < 12) return 'reports.dashboard.greeting.morning';
  if (hour < 18) return 'reports.dashboard.greeting.afternoon';
  return 'reports.dashboard.greeting.evening';
}

const sectionIcons: Record<DashboardSection, React.ReactNode> = {
  kpis: <BarChart3 size={14} />,
  calendar: <CalendarDays size={14} />,
  trend: <TrendingUp size={14} />,
  products: <PieChart size={14} />,
  hotProducts: <Flame size={14} />,
  financial: <Wallet size={14} />,
  stock: <Package size={14} />,
  destinationMix: <Landmark size={14} />,
};

export function DashboardView() {
  const { data: summary, isLoading: summaryLoading } = useDashboardSummary();
  const { t } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const tenantId = useAuthStore((state) => state.user?.tenantId ?? 'anonymous');
  const userId = useAuthStore((state) => state.user?.id ?? 'anonymous');
  const userName = useAuthStore((state) => state.user?.name ?? '');
  const scopeKey = `${tenantId}:${userId}`;
  const dateRange = useReportsStore((state) => state.dateRange);
  const sectionLabel = (section: DashboardSection) => t(sectionLabelKeys[section]);
  const widthOptions = useMemo(
    () => DASHBOARD_SPANS.map((span) => ({ value: span, label: t(widthLabelKeys[span]) })),
    [t],
  );

  const layout = useReportsStore(
    (state) => state.dashboardLayouts[scopeKey] ?? DEFAULT_DASHBOARD_LAYOUT,
  );
  const setDashboardLayout = useReportsStore((state) => state.setDashboardLayout);
  const reorderDashboardSection = useReportsStore((state) => state.reorderDashboardSection);
  const setDashboardSectionWidth = useReportsStore((state) => state.setDashboardSectionWidth);
  const toggleDashboardSection = useReportsStore((state) => state.toggleDashboardSection);
  const savedKpis = useReportsStore((state) => state.dashboardKpis[scopeKey]);
  const setDashboardKpis = useReportsStore((state) => state.setDashboardKpis);
  const resetDashboardKpis = useReportsStore((state) => state.resetDashboardKpis);
  const selectedKpis = savedKpis ?? DEFAULT_DASHBOARD_KPIS;

  const [showWidgetMenu, setShowWidgetMenu] = useState(false);
  const [showKpiConfig, setShowKpiConfig] = useState(false);
  const [breakpoint, setBreakpoint] = useState<DashboardBreakpoint>('lg');
  const widgetMenuRef = useRef<HTMLDivElement>(null);
  const widgetButtonRef = useRef<HTMLButtonElement>(null);
  const firstWidgetCheckboxRef = useRef<HTMLInputElement>(null);

  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 1200 });
  const responsiveLayouts = useMemo(() => getResponsiveLayouts(layout), [layout]);
  const orderedLayout = useMemo(() => sortDashboardLayout(layout), [layout]);

  const { data: kpiPreference } = useDashboardKpiPreference(userId !== 'anonymous', scopeKey);
  const { mutate: persistKpis } = useSaveDashboardKpis(scopeKey);
  const hydratedScopeRef = useRef<string | null>(null);
  const dirtyScopeRef = useRef<string | null>(null);

  const needsFinancial =
    showKpiConfig ||
    selectedKpis.some((id) => id.startsWith('period')) ||
    layout.some((item) => item.i === 'financial');
  const { data: financial } = useFinancialSummary(dateRange.from, dateRange.to, needsFinancial);

  useEffect(() => {
    if (!kpiPreference || hydratedScopeRef.current === scopeKey) return;
    hydratedScopeRef.current = scopeKey;
    if (dirtyScopeRef.current === scopeKey) return;

    const serverKpis = normalizeDashboardKpis(kpiPreference.kpis ?? []);
    if (serverKpis.length) {
      setDashboardKpis(scopeKey, serverKpis);
    } else if (savedKpis?.length) {
      // Migrate selections created before server-side persistence existed.
      persistKpis(savedKpis);
    }
  }, [kpiPreference, scopeKey, savedKpis, setDashboardKpis, persistKpis]);

  function handleSaveKpis(kpis: KpiId[]) {
    dirtyScopeRef.current = scopeKey;
    setDashboardKpis(scopeKey, kpis);
    persistKpis(kpis, {
      onError: () => toastService.error(t('reports.dashboard.kpiConfigSaveError')),
    });
    setShowKpiConfig(false);
  }

  function handleResetKpis() {
    dirtyScopeRef.current = scopeKey;
    resetDashboardKpis(scopeKey);
    persistKpis([...DEFAULT_DASHBOARD_KPIS], {
      onError: () => toastService.error(t('reports.dashboard.kpiConfigSaveError')),
    });
  }

  function toggleSection(section: DashboardSection) {
    toggleDashboardSection(scopeKey, section);
  }

  function moveSection(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= orderedLayout.length) return;
    reorderDashboardSection(scopeKey, index, target);
  }

  function persistGridLayout(nextLayout: unknown) {
    setDashboardLayout(scopeKey, fromResponsiveLayout(toDashboardLayout(nextLayout), breakpoint));
  }

  function closeWidgetMenu() {
    setShowWidgetMenu(false);
    widgetButtonRef.current?.focus();
  }

  useEffect(() => {
    if (!showWidgetMenu) return;

    firstWidgetCheckboxRef.current?.focus();

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      const clickedOutsideMenu = !widgetMenuRef.current?.contains(target);
      const clickedWidgetButton = widgetButtonRef.current?.contains(target);
      if (clickedOutsideMenu && !clickedWidgetButton) setShowWidgetMenu(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeWidgetMenu();
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showWidgetMenu]);

  function renderSection(section: DashboardSection, fullWidth: boolean) {
    switch (section) {
      case 'kpis':
        return summaryLoading ? (
          <div className={kpiGridClassName(fullWidth)}>
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} lines={2} className={fullWidth ? 'h-36' : 'h-full'} />
            ))}
          </div>
        ) : (
          <div className={kpiGridClassName(fullWidth)}>
            {selectedKpis.map((kpiId) => {
              const definition = KPI_CATALOG_BY_ID[kpiId];
              if (!definition) return null;
              const Icon = definition.icon;
              const comparison = definition.comparison?.(summary);

              return (
                <KpiCard
                  key={kpiId}
                  title={t(definition.labelKey)}
                  value={definition.value(summary, financial)}
                  format={definition.format}
                  icon={Icon}
                  color={definition.color}
                  featured={definition.featured}
                  to={definition.to}
                  change={definition.change?.(summary)}
                  comparisonLabel={
                    comparison
                      ? `${t(comparison.labelKey)} (${formatMoney(comparison.amount, baseCurrency)})`
                      : undefined
                  }
                  className={fullWidth ? 'h-fit' : 'h-full'}
                />
              );
            })}
          </div>
        );

      case 'calendar':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <WeekCalendarWidget />
            </div>
          </DeferredMount>
        );

      case 'trend':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <SalesTrendChart />
            </div>
          </DeferredMount>
        );

      case 'products':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <TopProductsChart />
            </div>
          </DeferredMount>
        );

      case 'hotProducts':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <HotProductsWidget />
            </div>
          </DeferredMount>
        );

      case 'financial':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <FinancialSummaryWidget />
            </div>
          </DeferredMount>
        );

      case 'stock':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <StockOverview />
            </div>
          </DeferredMount>
        );

      case 'destinationMix':
        return (
          <DeferredMount className="h-full" placeholder={<div className="h-full" />}>
            <div className="h-full rounded-2xl border border-border bg-surface p-4">
              <DestinationMixWidget />
            </div>
          </DeferredMount>
        );
    }
  }

  const greeting = `${t(greetingKey(new Date().getHours()))}, ${userName || t('reports.dashboard.userFallback')}`;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6">
        <div>
          <h1 className="text-xl font-light text-text-primary">{greeting}</h1>
          <p className="mt-0.5 text-sm text-text-secondary">{t('reports.dashboard.subtitle')}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
          <DateRangeFilter />
          <button
            type="button"
            onClick={() => setShowKpiConfig(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-text-secondary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:min-h-9"
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            {t('reports.dashboard.kpiConfig')}
          </button>
          <div className="relative">
            <button
              ref={widgetButtonRef}
              onClick={() => setShowWidgetMenu(!showWidgetMenu)}
              aria-expanded={showWidgetMenu}
              aria-controls="dashboard-widget-menu"
              className="flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-text-secondary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:min-h-9"
            >
              + Widgets
            </button>
            {showWidgetMenu && (
              <div
                ref={widgetMenuRef}
                id="dashboard-widget-menu"
                role="menu"
                aria-label={t('reports.dashboard.widgetMenuLabel')}
                className="absolute right-0 top-full z-20 mt-1 w-[min(14rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-2 shadow-lg"
              >
                <p className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-text-muted">
                  {t('reports.dashboard.widgetMenuHeading')}
                </p>
                {(Object.keys(sectionLabelKeys) as DashboardSection[]).map((section, index) => (
                  <label
                    key={section}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                  >
                    <input
                      ref={index === 0 ? firstWidgetCheckboxRef : undefined}
                      type="checkbox"
                      role="menuitemcheckbox"
                      aria-label={sectionLabel(section)}
                      aria-checked={layout.some((item) => item.i === section)}
                      checked={layout.some((item) => item.i === section)}
                      onChange={() => toggleSection(section)}
                      className="size-4 rounded border-border text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    />
                    <span className="flex items-center gap-1.5">
                      {sectionIcons[section]}
                      {sectionLabel(section)}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-6">
        <ReportBanner />
        <div ref={containerRef} className="mt-4">
          {mounted ? (
            <Responsive
              layouts={responsiveLayouts}
              breakpoints={{ lg: 1100, md: 820, sm: 560, xs: 300, xxs: 0 }}
              cols={RESPONSIVE_COLS}
              width={width}
              rowHeight={32}
              margin={[16, 16]}
              containerPadding={[0, 0]}
              dragConfig={{ enabled: true, handle: '.dashboard-drag-handle' }}
              resizeConfig={{ enabled: true, handles: ['se'] }}
              compactor={verticalCompactor}
              onBreakpointChange={(next) => setBreakpoint(next as DashboardBreakpoint)}
              onDragStop={(nextLayout) => persistGridLayout(nextLayout)}
              onResizeStop={(nextLayout) => persistGridLayout(nextLayout)}
            >
              {layout.map((item) => {
                const section = item.i;
                const index = orderedLayout.findIndex((ordered) => ordered.i === section);
                return (
                  <div key={section} className="h-full min-h-0 overflow-hidden">
                    <DashboardSectionShell
                      id={section}
                      title={sectionLabel(section)}
                      icon={sectionIcons[section]}
                      width={item.w}
                      widthOptions={widthOptions}
                      canMoveUp={index > 0}
                      canMoveDown={index >= 0 && index < orderedLayout.length - 1}
                      onMoveUp={() => moveSection(index, -1)}
                      onMoveDown={() => moveSection(index, 1)}
                      onWidthChange={(width) => setDashboardSectionWidth(scopeKey, section, width)}
                    >
                      {renderSection(section, item.w === DASHBOARD_COLS)}
                    </DashboardSectionShell>
                  </div>
                );
              })}
            </Responsive>
          ) : (
            <div className="h-96" />
          )}
        </div>
      </div>
      <KpiConfiguratorModal
        open={showKpiConfig}
        selectedKpis={selectedKpis}
        summary={summary}
        financial={financial}
        onSave={handleSaveKpis}
        onReset={handleResetKpis}
        onClose={() => setShowKpiConfig(false)}
      />
    </div>
  );
}
