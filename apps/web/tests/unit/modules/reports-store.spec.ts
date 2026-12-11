import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_DASHBOARD_LAYOUT,
  useReportsStore,
  type DashboardLayout,
  type DashboardSection,
} from '@/modules/reports/store/reports-store';

const SCOPE_KEY = 'tenant-1:user-1';

function ids(layout: DashboardLayout): DashboardSection[] {
  return layout.map((item) => item.i);
}

function item(layout: DashboardLayout, section: DashboardSection) {
  const found = layout.find((entry) => entry.i === section);
  if (!found) throw new Error(`Missing section: ${section}`);
  return found;
}

function resetStore() {
  useReportsStore.setState({ dashboardLayouts: {} });
  localStorage.clear();
}

describe('reports store — dashboard layout', () => {
  beforeEach(resetStore);

  it('returns the default layout when the scope has no saved layout', () => {
    expect(useReportsStore.getState().getDashboardLayout(SCOPE_KEY)).toEqual(
      DEFAULT_DASHBOARD_LAYOUT,
    );
  });

  it('normalizes layouts received from react-grid-layout', () => {
    useReportsStore.getState().setDashboardLayout(SCOPE_KEY, [
      { i: 'stock', x: 8, y: 0, w: 40, h: 8 },
      { i: 'kpis', x: 0, y: 12, w: 12, h: 4 },
    ] as DashboardLayout);

    const layout = useReportsStore.getState().getDashboardLayout(SCOPE_KEY);
    expect(ids(layout)).toEqual(['stock', 'kpis']);
    expect(item(layout, 'stock')).toMatchObject({ x: 0, w: 12 });
  });

  it('reorders a section moving it forward', () => {
    useReportsStore.getState().setDashboardLayout(SCOPE_KEY, DEFAULT_DASHBOARD_LAYOUT);

    useReportsStore.getState().reorderDashboardSection(SCOPE_KEY, 0, 2);

    expect(ids(useReportsStore.getState().getDashboardLayout(SCOPE_KEY))).toEqual([
      'calendar',
      'trend',
      'kpis',
      'products',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);
  });

  it('reorders a section moving it backward', () => {
    useReportsStore.getState().setDashboardLayout(SCOPE_KEY, DEFAULT_DASHBOARD_LAYOUT);

    useReportsStore.getState().reorderDashboardSection(SCOPE_KEY, 3, 1);

    expect(ids(useReportsStore.getState().getDashboardLayout(SCOPE_KEY))).toEqual([
      'kpis',
      'products',
      'calendar',
      'trend',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);
  });

  it('ignores out-of-range reorders', () => {
    useReportsStore.getState().setDashboardLayout(SCOPE_KEY, DEFAULT_DASHBOARD_LAYOUT);

    useReportsStore.getState().reorderDashboardSection(SCOPE_KEY, -1, 2);
    useReportsStore.getState().reorderDashboardSection(SCOPE_KEY, 0, 99);
    useReportsStore.getState().reorderDashboardSection(SCOPE_KEY, 2, 2);

    expect(useReportsStore.getState().getDashboardLayout(SCOPE_KEY)).toEqual(
      DEFAULT_DASHBOARD_LAYOUT,
    );
  });

  it('cycles a section width and persists the new span', () => {
    useReportsStore.getState().cycleDashboardSectionWidth(SCOPE_KEY, 'calendar');

    expect(item(useReportsStore.getState().getDashboardLayout(SCOPE_KEY), 'calendar').w).toBe(8);

    useReportsStore.getState().cycleDashboardSectionWidth(SCOPE_KEY, 'calendar');
    expect(item(useReportsStore.getState().getDashboardLayout(SCOPE_KEY), 'calendar').w).toBe(12);
  });

  it('sets an exact section width and persists the span', () => {
    useReportsStore.getState().setDashboardSectionWidth(SCOPE_KEY, 'calendar', 4);

    expect(item(useReportsStore.getState().getDashboardLayout(SCOPE_KEY), 'calendar').w).toBe(4);
  });

  it('stores the geometry reported by resizing', () => {
    useReportsStore.getState().resizeDashboardSection(SCOPE_KEY, 'trend', 6, 9);

    expect(item(useReportsStore.getState().getDashboardLayout(SCOPE_KEY), 'trend')).toMatchObject({
      w: 6,
      h: 9,
    });
  });

  it('toggles a section off and back on with its geometry intact', () => {
    useReportsStore.getState().toggleDashboardSection(SCOPE_KEY, 'trend');

    expect(ids(useReportsStore.getState().getDashboardLayout(SCOPE_KEY))).toEqual([
      'kpis',
      'calendar',
      'products',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);

    useReportsStore.getState().toggleDashboardSection(SCOPE_KEY, 'trend');

    expect(item(useReportsStore.getState().getDashboardLayout(SCOPE_KEY), 'trend')).toMatchObject({
      w: 8,
      h: 8,
    });
  });

  it('keeps independent layouts per tenant/user scope', () => {
    useReportsStore.getState().reorderDashboardSection('tenant-1:user-1', 0, 1);
    useReportsStore.getState().reorderDashboardSection('tenant-2:user-9', 4, 0);

    expect(ids(useReportsStore.getState().getDashboardLayout('tenant-1:user-1'))).toEqual([
      'calendar',
      'kpis',
      'trend',
      'products',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);
    expect(ids(useReportsStore.getState().getDashboardLayout('tenant-2:user-9'))).toEqual([
      'hotProducts',
      'kpis',
      'calendar',
      'trend',
      'products',
      'financial',
      'stock',
      'destinationMix',
    ]);
  });

  it('migrates section id arrays already stored in localStorage', async () => {
    localStorage.setItem(
      'atrio-reports',
      JSON.stringify({
        state: { dashboardLayouts: { [SCOPE_KEY]: ['stock', 'kpis'] } },
        version: 0,
      }),
    );

    await useReportsStore.persist.rehydrate();

    expect(ids(useReportsStore.getState().getDashboardLayout(SCOPE_KEY))).toEqual([
      'hotProducts',
      'financial',
      'stock',
      'kpis',
      'destinationMix',
    ]);
  });

  it('persists layouts under the atrio-reports key', () => {
    useReportsStore
      .getState()
      .setDashboardLayout(
        SCOPE_KEY,
        useReportsStore.getState().getDashboardLayout(SCOPE_KEY).slice(-2),
      );

    const raw = localStorage.getItem('atrio-reports');
    expect(raw).not.toBeNull();
    expect(raw).toContain(SCOPE_KEY);
    expect(raw).toContain('stock');
    expect(raw).toContain('"w":8');
  });
});
