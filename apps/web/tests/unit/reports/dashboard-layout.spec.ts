import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DASHBOARD_LAYOUT,
  RESPONSIVE_COLS,
  cycleDashboardSectionWidth,
  fromResponsiveLayout,
  getDefaultLayoutItem,
  getResponsiveLayouts,
  kpiGridClassName,
  packDashboardLayout,
  reorderDashboardSection,
  resizeDashboardSection,
  setDashboardSectionWidth,
  sortDashboardLayout,
  toDashboardLayout,
  toggleDashboardSection,
  type DashboardLayout,
  type DashboardSection,
} from '@/modules/reports/lib/dashboard-layout';

function ids(layout: DashboardLayout): DashboardSection[] {
  return layout.map((item) => item.i);
}

function item(layout: DashboardLayout, section: DashboardSection) {
  const found = layout.find((entry) => entry.i === section);
  if (!found) throw new Error(`Missing section: ${section}`);
  return found;
}

describe('dashboard layout helpers', () => {
  it('builds the default 12-column layout', () => {
    expect(ids(DEFAULT_DASHBOARD_LAYOUT)).toEqual([
      'kpis',
      'calendar',
      'trend',
      'products',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);
    expect(item(DEFAULT_DASHBOARD_LAYOUT, 'kpis').w).toBe(12);
    expect(item(DEFAULT_DASHBOARD_LAYOUT, 'calendar').w).toBe(4);
    expect(item(DEFAULT_DASHBOARD_LAYOUT, 'trend').w).toBe(8);
  });

  it('gives every widget in the same row the same height', () => {
    const layout = DEFAULT_DASHBOARD_LAYOUT;

    expect(item(layout, 'calendar').h).toBe(item(layout, 'trend').h);
    expect(item(layout, 'products').h).toBe(item(layout, 'stock').h);
    expect(item(layout, 'trend').y).toBe(item(layout, 'calendar').y);
  });

  it('keeps full-width KPI cards on their own row with their natural height', () => {
    const layout = packDashboardLayout(DEFAULT_DASHBOARD_LAYOUT.map((item) => ({ ...item })));

    expect(item(layout, 'kpis')).toMatchObject({ x: 0, y: 0, w: 12, h: 4 });
    expect(item(layout, 'calendar').y).toBe(4);
  });

  it('wraps KPI cards into two columns when the section shares a row', () => {
    expect(kpiGridClassName(true)).toContain('md:grid-cols-4');
    expect(kpiGridClassName(true)).toContain('h-fit');
    expect(kpiGridClassName(true)).not.toContain('h-full');
    expect(kpiGridClassName(true)).not.toContain('grid-rows-2');
    expect(kpiGridClassName(false)).toContain('grid-cols-2');
    expect(kpiGridClassName(false)).toContain('grid-rows-2');
    expect(kpiGridClassName(false)).toContain('h-full');
  });

  it('uses the original KPI height as the minimum height', () => {
    const kpis = getDefaultLayoutItem('kpis');

    expect(kpis.h).toBe(4);
    expect(kpis.minH).toBe(4);
  });

  it('gives wrapped KPI cards room for two rows', () => {
    const layout = toDashboardLayout([{ i: 'kpis', x: 0, y: 0, w: 6, h: 4 }]);

    expect(item(layout, 'kpis')).toMatchObject({ w: 6, h: 8 });
    expect(item(DEFAULT_DASHBOARD_LAYOUT, 'kpis').h).toBe(4);
  });

  it('migrates the old section id array into layout items', () => {
    const layout = toDashboardLayout(['stock', 'kpis']);

    expect(ids(layout)).toEqual(['stock', 'kpis']);
    expect(item(layout, 'stock')).toMatchObject({ i: 'stock', w: 8 });
    expect(item(layout, 'kpis')).toMatchObject({ i: 'kpis', w: 12 });
  });

  it('packs gaps and equalizes row heights automatically', () => {
    const layout = toDashboardLayout([
      { i: 'kpis', x: 0, y: 0, w: 6, h: 4 },
      { i: 'calendar', x: 6, y: 0, w: 6, h: 10 },
      { i: 'trend', x: 0, y: 20, w: 8, h: 5 },
    ]);

    expect(ids(layout)).toEqual(['kpis', 'calendar', 'trend']);
    expect(item(layout, 'kpis')).toMatchObject({ x: 0, y: 0, h: 10 });
    expect(item(layout, 'calendar')).toMatchObject({ x: 6, y: 0, h: 10 });
    expect(item(layout, 'trend')).toMatchObject({ x: 0, y: 10, h: 5 });
  });

  it('drops invalid and duplicate persisted items', () => {
    const layout = toDashboardLayout([
      { i: 'kpis', x: 20, y: 0, w: 99, h: 0 },
      { i: 'kpis', x: 0, y: 9, w: 6, h: 7 },
      { i: 'unknown', x: 0, y: 0, w: 4, h: 4 },
    ]);

    expect(ids(layout)).toEqual(['kpis']);
    expect(layout[0]).toMatchObject({ x: 0, w: 12, h: 4 });
  });

  it('sets an exact section width for dropdown selection', () => {
    const layout = setDashboardSectionWidth(DEFAULT_DASHBOARD_LAYOUT, 'trend', 4);

    expect(item(layout, 'trend').w).toBe(4);
    expect(item(layout, 'trend').x).toBeLessThanOrEqual(8);
  });

  it('cycles widths through 12, 6, 4 and 8 columns', () => {
    let layout = DEFAULT_DASHBOARD_LAYOUT;

    layout = cycleDashboardSectionWidth(layout, 'kpis');
    expect(item(layout, 'kpis').w).toBe(6);
    layout = cycleDashboardSectionWidth(layout, 'kpis');
    expect(item(layout, 'kpis').w).toBe(4);
    layout = cycleDashboardSectionWidth(layout, 'kpis');
    expect(item(layout, 'kpis').w).toBe(8);
    layout = cycleDashboardSectionWidth(layout, 'kpis');
    expect(item(layout, 'kpis').w).toBe(12);
    expect(item(layout, 'kpis').h).toBe(4);
  });

  it('clamps x when a width increase would overflow the grid', () => {
    const layout = resizeDashboardSection(
      [{ ...item(DEFAULT_DASHBOARD_LAYOUT, 'calendar'), x: 9, w: 4 }],
      'calendar',
      12,
      8,
    );

    expect(layout[0]).toMatchObject({ x: 0, w: 12 });
  });

  it('reorders sections by their compacted visual order', () => {
    const layout = reorderDashboardSection(DEFAULT_DASHBOARD_LAYOUT, 6, 0);

    expect(ids(sortDashboardLayout(layout))).toEqual([
      'stock',
      'kpis',
      'calendar',
      'trend',
      'products',
      'hotProducts',
      'financial',
      'destinationMix',
    ]);
  });

  it('keeps hidden sections hidden when normalizing a saved layout', () => {
    const hidden = toggleDashboardSection(DEFAULT_DASHBOARD_LAYOUT, 'trend');

    expect(ids(toDashboardLayout(hidden))).not.toContain('trend');
  });

  it('closes grid gaps when widgets are hidden', () => {
    let layout = toggleDashboardSection(DEFAULT_DASHBOARD_LAYOUT, 'trend');
    layout = toggleDashboardSection(layout, 'products');

    expect(ids(layout)).toEqual([
      'kpis',
      'calendar',
      'hotProducts',
      'financial',
      'stock',
      'destinationMix',
    ]);
    expect(item(layout, 'calendar')).toMatchObject({ x: 0, y: 4, h: 8 });
    expect(item(layout, 'stock')).toMatchObject({ x: 4, y: 12, h: 8 });
  });

  it('derives breakpoint layouts from the canonical 12-column layout', () => {
    const layouts = getResponsiveLayouts(DEFAULT_DASHBOARD_LAYOUT);

    expect(RESPONSIVE_COLS.lg).toBe(12);
    expect(layouts.lg).toEqual(DEFAULT_DASHBOARD_LAYOUT);
    expect(layouts.md).toHaveLength(DEFAULT_DASHBOARD_LAYOUT.length);
    expect(item(layouts.sm, 'calendar').w).toBe(2);
    expect(item(layouts.xs, 'products').w).toBe(2);
    expect(layouts.sm.every((entry) => entry.x + entry.w <= RESPONSIVE_COLS.sm)).toBe(true);
    expect(item(layouts.sm, 'calendar').h).toBe(item(layouts.sm, 'trend').h);
  });

  it('round-trips breakpoint edits back to canonical 12-column spans', () => {
    const layouts = getResponsiveLayouts(DEFAULT_DASHBOARD_LAYOUT);

    expect(fromResponsiveLayout(layouts.md, 'md')).toEqual(DEFAULT_DASHBOARD_LAYOUT);
    expect(fromResponsiveLayout(layouts.sm, 'sm')).toEqual(DEFAULT_DASHBOARD_LAYOUT);
  });
});
