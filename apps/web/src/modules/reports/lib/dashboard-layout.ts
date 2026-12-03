export const DASHBOARD_SECTIONS = [
  'kpis',
  'calendar',
  'trend',
  'products',
  'hotProducts',
  'financial',
  'stock',
  'destinationMix',
] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];

export const DASHBOARD_COLS = 12;
export const DASHBOARD_SPANS = [12, 6, 4, 8] as const;
export type DashboardSpan = (typeof DASHBOARD_SPANS)[number];

export const RESPONSIVE_COLS = {
  lg: 12,
  md: 10,
  sm: 6,
  xs: 3,
  xxs: 1,
} as const;
export type DashboardBreakpoint = keyof typeof RESPONSIVE_COLS;

export interface DashboardLayoutItem {
  i: DashboardSection;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
}

export type DashboardLayout = DashboardLayoutItem[];

interface SectionGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SECTION_GEOMETRY: Record<DashboardSection, SectionGeometry> = {
  kpis: { x: 0, y: 0, w: 12, h: 4 },
  calendar: { x: 0, y: 4, w: 4, h: 8 },
  trend: { x: 4, y: 4, w: 8, h: 7 },
  products: { x: 0, y: 12, w: 6, h: 7 },
  hotProducts: { x: 6, y: 12, w: 6, h: 8 },
  financial: { x: 0, y: 19, w: 4, h: 7 },
  stock: { x: 4, y: 19, w: 8, h: 8 },
  destinationMix: { x: 0, y: 27, w: 12, h: 9 },
};

const HEIGHT_BONUS: Record<DashboardBreakpoint, number> = {
  lg: 0,
  md: 0,
  sm: 1,
  xs: 2,
  xxs: 4,
};

const SPAN_COLS: Record<DashboardBreakpoint, Record<DashboardSpan, number>> = {
  lg: { 12: 12, 6: 6, 4: 4, 8: 8 },
  md: { 12: 10, 6: 5, 4: 3, 8: 7 },
  sm: { 12: 6, 6: 3, 4: 2, 8: 4 },
  xs: { 12: 3, 6: 2, 4: 1, 8: 2 },
  xxs: { 12: 1, 6: 1, 4: 1, 8: 1 },
};

const COLS_SPAN: Record<DashboardBreakpoint, Partial<Record<number, DashboardSpan>>> = {
  lg: { 12: 12, 6: 6, 4: 4, 8: 8 },
  md: { 10: 12, 7: 8, 5: 6, 3: 4 },
  sm: { 6: 12, 4: 8, 3: 6, 2: 4 },
  xs: { 3: 12, 2: 6, 1: 4 },
  xxs: { 1: 12 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSection(value: unknown): value is DashboardSection {
  return typeof value === 'string' && DASHBOARD_SECTIONS.includes(value as DashboardSection);
}

function boundedInt(value: unknown, min: number, max: number, fallback: number): number {
  const safeMax = Math.max(min, max);
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(Math.max(parsed, min), safeMax);
}

export function getDefaultLayoutItem(section: DashboardSection): DashboardLayoutItem {
  const geometry = SECTION_GEOMETRY[section];
  return {
    i: section,
    ...geometry,
    minW: 4,
    minH: section === 'kpis' ? geometry.h : Math.max(3, geometry.h - 2),
  };
}

export function kpiGridClassName(fullWidth: boolean): string {
  return fullWidth
    ? 'grid h-fit grid-cols-2 gap-4 md:grid-cols-4'
    : 'grid h-full grid-cols-2 grid-rows-2 gap-4';
}

export function packDashboardLayout(
  items: DashboardLayout,
  cols: number = DASHBOARD_COLS,
): DashboardLayout {
  const rows: DashboardLayout[] = [];
  let row: DashboardLayout = [];
  let used = 0;

  for (const item of items) {
    const w = Math.max(1, Math.min(item.w, cols));
    const fullWidthKpis = item.i === 'kpis' && w >= cols;
    const h =
      item.i === 'kpis'
        ? fullWidthKpis
          ? SECTION_GEOMETRY.kpis.h
          : Math.max(item.h, 8)
        : item.h;
    if (row.length > 0 && (used + w > cols || fullWidthKpis)) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push({ ...item, w, h });
    used += w;
    if (fullWidthKpis) {
      rows.push(row);
      row = [];
      used = 0;
    }
  }
  if (row.length > 0) rows.push(row);

  let y = 0;
  return rows.flatMap((rowItems) => {
    const rowHeight = Math.max(...rowItems.map((item) => item.h));
    let x = 0;
    const packed = rowItems.map((item) => {
      const next = { ...item, x, y, h: rowHeight };
      x += next.w;
      return next;
    });
    y += rowHeight;
    return packed;
  });
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = packDashboardLayout(
  DASHBOARD_SECTIONS.map(getDefaultLayoutItem),
);

function normalizeLayoutItem(value: unknown): DashboardLayoutItem | null {
  if (!isRecord(value) || !isSection(value.i)) return null;

  const base = getDefaultLayoutItem(value.i);
  const w = boundedInt(value.w, base.minW, DASHBOARD_COLS, base.w);
  const hValue = typeof value.h === 'number' && value.h > 0 ? value.h : undefined;
  const h = boundedInt(hValue, base.minH, 24, base.h);
  const x = boundedInt(value.x, 0, DASHBOARD_COLS - w, Math.min(base.x, DASHBOARD_COLS - w));
  const y = boundedInt(value.y, 0, 1000, base.y);

  return { ...base, x, y, w, h };
}

export function toDashboardLayout(value: unknown): DashboardLayout {
  if (!Array.isArray(value) || value.length === 0) return [];

  if (value.every(isSection)) {
    return packDashboardLayout(value.map(getDefaultLayoutItem));
  }

  const seen = new Set<DashboardSection>();
  const layout: DashboardLayout = [];
  for (const entry of value) {
    const item = normalizeLayoutItem(entry);
    if (!item || seen.has(item.i)) continue;
    seen.add(item.i);
    layout.push(item);
  }
  return packDashboardLayout(layout);
}

export function sortDashboardLayout(layout: DashboardLayout): DashboardLayout {
  return layout
    .map((item, index) => ({ item, index }))
    .sort((a, b) =>
      a.item.y - b.item.y || a.item.x - b.item.x || a.index - b.index,
    )
    .map(({ item }) => item);
}

export function reorderDashboardSection(
  layout: DashboardLayout,
  from: number,
  to: number,
): DashboardLayout {
  if (from === to || from < 0 || to < 0 || from >= layout.length || to >= layout.length) {
    return layout;
  }

  const ordered = sortDashboardLayout(layout);
  const [moved] = ordered.splice(from, 1);
  ordered.splice(to, 0, moved);
  return packDashboardLayout(ordered.map((item) => ({ ...item })));
}

export function cycleDashboardSectionWidth(
  layout: DashboardLayout,
  section: DashboardSection,
): DashboardLayout {
  return packDashboardLayout(
    layout.map((item) => {
      if (item.i !== section) return item;

      const currentIndex = DASHBOARD_SPANS.indexOf(item.w as DashboardSpan);
      const nextWidth = DASHBOARD_SPANS[(currentIndex + 1) % DASHBOARD_SPANS.length];
      return {
        ...item,
        w: nextWidth,
        x: Math.min(item.x, DASHBOARD_COLS - nextWidth),
      };
    }),
  );
}

export function setDashboardSectionWidth(
  layout: DashboardLayout,
  section: DashboardSection,
  width: number,
): DashboardLayout {
  return packDashboardLayout(
    layout.map((item) => {
      if (item.i !== section) return item;

      const nextWidth = boundedInt(width, item.minW, DASHBOARD_COLS, item.w);
      return {
        ...item,
        w: nextWidth,
        x: Math.min(item.x, DASHBOARD_COLS - nextWidth),
      };
    }),
  );
}

export function resizeDashboardSection(
  layout: DashboardLayout,
  section: DashboardSection,
  w: number,
  h: number,
): DashboardLayout {
  return packDashboardLayout(
    layout.map((item) => {
      if (item.i !== section) return item;

      const nextWidth = boundedInt(w, item.minW, DASHBOARD_COLS, item.w);
      return {
        ...item,
        w: nextWidth,
        h: boundedInt(h, item.minH, 24, item.h),
        x: Math.min(item.x, DASHBOARD_COLS - nextWidth),
      };
    }),
  );
}

export function moveDashboardSection(
  layout: DashboardLayout,
  section: DashboardSection,
  x: number,
  y: number,
): DashboardLayout {
  return packDashboardLayout(
    layout.map((item) => {
      if (item.i !== section) return item;
      return {
        ...item,
        x: boundedInt(x, 0, DASHBOARD_COLS - item.w, item.x),
        y: boundedInt(y, 0, 1000, item.y),
      };
    }),
  );
}

export function toggleDashboardSection(
  layout: DashboardLayout,
  section: DashboardSection,
): DashboardLayout {
  if (layout.some((item) => item.i === section)) {
    return packDashboardLayout(layout.filter((item) => item.i !== section));
  }

  const reordered = [...layout];
  const canonicalIndex = DASHBOARD_SECTIONS.indexOf(section);
  const insertionIndex = reordered.findIndex(
    (item) => DASHBOARD_SECTIONS.indexOf(item.i) > canonicalIndex,
  );
  reordered.splice(insertionIndex === -1 ? reordered.length : insertionIndex, 0, getDefaultLayoutItem(section));
  return packDashboardLayout(reordered);
}

export function getResponsiveLayouts(
  layout: DashboardLayout,
): Record<DashboardBreakpoint, DashboardLayout> {
  const layouts = {} as Record<DashboardBreakpoint, DashboardLayout>;

  for (const breakpoint of Object.keys(RESPONSIVE_COLS) as DashboardBreakpoint[]) {
    const cols = RESPONSIVE_COLS[breakpoint];
    layouts[breakpoint] = packDashboardLayout(
      layout.map((item) => {
        const w =
          SPAN_COLS[breakpoint][item.w as DashboardSpan] ??
          boundedInt(Math.round((item.w / DASHBOARD_COLS) * cols), 1, cols, item.w);
        return {
          ...item,
          w,
          minW: Math.min(item.minW, cols),
          h: Math.max(item.minH, item.h + HEIGHT_BONUS[breakpoint]),
          x: boundedInt(Math.floor((item.x / DASHBOARD_COLS) * cols), 0, cols - w, 0),
        };
      }),
      cols,
    );
  }

  return layouts;
}

export function fromResponsiveLayout(
  layout: DashboardLayout,
  breakpoint: DashboardBreakpoint,
): DashboardLayout {
  const cols = RESPONSIVE_COLS[breakpoint];

  return packDashboardLayout(
    layout.map((item) => {
      const base = getDefaultLayoutItem(item.i);
      const w =
        COLS_SPAN[breakpoint][item.w] ??
        boundedInt(Math.round((item.w / cols) * DASHBOARD_COLS), 1, DASHBOARD_COLS, item.w);

      return {
        ...item,
        w,
        minW: base.minW,
        minH: base.minH,
        h: Math.max(base.minH, item.h - HEIGHT_BONUS[breakpoint]),
        x: boundedInt(Math.round((item.x / cols) * DASHBOARD_COLS), 0, DASHBOARD_COLS - w, 0),
      };
    }),
  );
}
