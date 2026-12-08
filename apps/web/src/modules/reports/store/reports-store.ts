import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_DASHBOARD_LAYOUT,
  cycleDashboardSectionWidth,
  getDefaultLayoutItem,
  moveDashboardSection,
  reorderDashboardSection,
  resizeDashboardSection,
  setDashboardSectionWidth,
  toDashboardLayout,
  toggleDashboardSection,
} from '../lib/dashboard-layout';
import type { DashboardLayout, DashboardSection } from '../lib/dashboard-layout';
import {
  DEFAULT_DASHBOARD_KPIS,
  normalizeDashboardKpis,
  type KpiId,
} from '../lib/dashboard-kpis';

export {
  DASHBOARD_COLS,
  DASHBOARD_SECTIONS,
  DASHBOARD_SPANS,
  DEFAULT_DASHBOARD_LAYOUT,
  RESPONSIVE_COLS,
  fromResponsiveLayout,
  getResponsiveLayouts,
  sortDashboardLayout,
} from '../lib/dashboard-layout';
export type {
  DashboardBreakpoint,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardSection,
  DashboardSpan,
} from '../lib/dashboard-layout';

export interface DateRange {
  from: string;
  to: string;
  preset: 'today' | 'thisWeek' | 'thisMonth' | 'lastMonth' | 'custom';
}

interface ReportsState {
  dateRange: DateRange;
  selectedView: 'dashboard' | 'history' | 'definitions';
  dashboardLayouts: Record<string, DashboardLayout>;
  dashboardKpis: Record<string, KpiId[]>;
  setDateRange: (range: DateRange) => void;
  setSelectedView: (view: ReportsState['selectedView']) => void;
  getDashboardLayout: (scopeKey: string) => DashboardLayout;
  setDashboardLayout: (scopeKey: string, layout: DashboardLayout) => void;
  getDashboardKpis: (scopeKey: string) => KpiId[];
  setDashboardKpis: (scopeKey: string, kpis: KpiId[]) => void;
  resetDashboardKpis: (scopeKey: string) => void;
  moveDashboardSection: (scopeKey: string, section: DashboardSection, x: number, y: number) => void;
  resizeDashboardSection: (scopeKey: string, section: DashboardSection, w: number, h: number) => void;
  cycleDashboardSectionWidth: (scopeKey: string, section: DashboardSection) => void;
  setDashboardSectionWidth: (scopeKey: string, section: DashboardSection, width: number) => void;
  reorderDashboardSection: (scopeKey: string, from: number, to: number) => void;
  toggleDashboardSection: (scopeKey: string, section: DashboardSection) => void;
}

function getPresetRange(preset: DateRange['preset']): DateRange {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().split('T')[0];

  switch (preset) {
    case 'today': {
      return { from: fmt(now), to: fmt(now), preset };
    }
    case 'thisWeek': {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      return { from: fmt(start), to: fmt(now), preset };
    }
    case 'thisMonth': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: fmt(start), to: fmt(now), preset };
    }
    case 'lastMonth': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: fmt(start), to: fmt(end), preset };
    }
    default:
      return { from: fmt(new Date(now.getFullYear(), now.getMonth(), 1)), to: fmt(now), preset: 'thisMonth' };
  }
}

function cloneDefaultLayout(): DashboardLayout {
  return DEFAULT_DASHBOARD_LAYOUT.map((item) => ({ ...item }));
}

const PERSIST_VERSION = 4;

function withNewSections(layout: unknown, sections: DashboardSection[]): DashboardLayout {
  let next = toDashboardLayout(layout);
  for (const section of sections) {
    if (!next.some((item) => item.i === section)) {
      next = toggleDashboardSection(next, section);
    }
  }
  return next;
}

function withDestinationMixHeight(layout: DashboardLayout, height: number): DashboardLayout {
  return layout.map((item) => {
    if (item.i !== 'destinationMix' || item.h <= height) return item;
    return { ...item, h: height, minH: Math.min(item.minH, height - 2) };
  });
}

export const useReportsStore = create<ReportsState>()(
  persist(
    (set, get) => ({
      dateRange: getPresetRange('thisMonth'),
      selectedView: 'dashboard',
      dashboardLayouts: {},
      dashboardKpis: {},
      setDateRange: (range) => set({ dateRange: range }),
      setSelectedView: (view) => set({ selectedView: view }),
      getDashboardLayout: (scopeKey) => {
        const saved = get().dashboardLayouts[scopeKey];
        return saved ? saved.map((item) => ({ ...item })) : cloneDefaultLayout();
      },
      setDashboardLayout: (scopeKey, layout) =>
        set((state) => ({
          dashboardLayouts: { ...state.dashboardLayouts, [scopeKey]: toDashboardLayout(layout) },
        })),
      getDashboardKpis: (scopeKey) => {
        const saved = get().dashboardKpis[scopeKey];
        return saved ? [...saved] : [...DEFAULT_DASHBOARD_KPIS];
      },
      setDashboardKpis: (scopeKey, kpis) =>
        set((state) => ({
          dashboardKpis: {
            ...state.dashboardKpis,
            [scopeKey]: normalizeDashboardKpis(kpis),
          },
        })),
      resetDashboardKpis: (scopeKey) =>
        set((state) => {
          const next = { ...state.dashboardKpis };
          delete next[scopeKey];
          return { dashboardKpis: next };
        }),
      moveDashboardSection: (scopeKey, section, x, y) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: moveDashboardSection(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              section,
              x,
              y,
            ),
          },
        })),
      resizeDashboardSection: (scopeKey, section, w, h) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: resizeDashboardSection(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              section,
              w,
              h,
            ),
          },
        })),
      cycleDashboardSectionWidth: (scopeKey, section) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: cycleDashboardSectionWidth(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              section,
            ),
          },
        })),
      setDashboardSectionWidth: (scopeKey, section, width) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: setDashboardSectionWidth(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              section,
              width,
            ),
          },
        })),
      reorderDashboardSection: (scopeKey, from, to) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: reorderDashboardSection(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              from,
              to,
            ),
          },
        })),
      toggleDashboardSection: (scopeKey, section) =>
        set((state) => ({
          dashboardLayouts: {
            ...state.dashboardLayouts,
            [scopeKey]: toggleDashboardSection(
              state.dashboardLayouts[scopeKey] ?? cloneDefaultLayout(),
              section,
            ),
          },
        })),
    }),
    {
      name: 'atrio-reports',
      version: PERSIST_VERSION,
      partialize: (state) => ({
        dashboardLayouts: state.dashboardLayouts,
        dashboardKpis: state.dashboardKpis,
      }),
      migrate: (persistedState, version) => {
        const persisted = persistedState as Partial<ReportsState> | undefined;
        const savedLayouts = persisted?.dashboardLayouts as Record<string, unknown> | undefined;
        if (!savedLayouts) return persistedState as ReportsState;
        const fromVersion = typeof version === 'number' ? version : 0;
        const sections: DashboardSection[] = [];
        if (fromVersion < 2) sections.push('hotProducts', 'financial');
        if (fromVersion < 3) sections.push('destinationMix');
        return {
          ...persisted,
          dashboardLayouts: Object.fromEntries(
            Object.entries(savedLayouts).map(([scopeKey, layout]) => {
              const next = withNewSections(layout, sections);
              return [
                scopeKey,
                fromVersion < 4 ? withDestinationMixHeight(next, 9) : next,
              ];
            }),
          ),
        } as ReportsState;
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ReportsState> | undefined;
        const savedLayouts = persisted?.dashboardLayouts as Record<string, unknown> | undefined;
        return {
          ...currentState,
          ...persisted,
          dashboardLayouts: Object.fromEntries(
            Object.entries(savedLayouts ?? {}).map(([scopeKey, layout]) => [
              scopeKey,
              toDashboardLayout(layout),
            ]),
          ),
        };
      },
    },
  ),
);

export { getDefaultLayoutItem };
