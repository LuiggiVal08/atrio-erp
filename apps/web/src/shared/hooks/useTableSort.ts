import { useMemo, useState } from 'react';

export type SortDir = 'asc' | 'desc';

export function compareSortValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  const da = a instanceof Date ? a.getTime() : NaN;
  const db = b instanceof Date ? b.getTime() : NaN;
  if (!Number.isNaN(da) && !Number.isNaN(db) && (a instanceof Date || b instanceof Date))
    return da - db;
  const sa = String(a).trim();
  const sb = String(b).trim();
  const na = Number(sa.replace(',', '.'));
  const nb = Number(sb.replace(',', '.'));
  if (
    sa !== '' &&
    sb !== '' &&
    !Number.isNaN(na) &&
    !Number.isNaN(nb) &&
    /^-?\d+(\.\d+)?$/.test(sa) &&
    /^-?\d+(\.\d+)?$/.test(sb)
  ) {
    return na - nb;
  }
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
}

export function useTableSort<T>(items: T[], initial?: { key: keyof T | string; dir: SortDir }) {
  const [sortKey, setSortKey] = useState<keyof T | string | null>(initial?.key ?? null);
  const [sortDir, setSortDir] = useState<SortDir>(initial?.dir ?? 'asc');

  const toggle = (key: keyof T | string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sorted = useMemo(() => {
    if (!sortKey) return items;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...items].sort(
      (a, b) => dir * compareSortValues((a as any)[sortKey], (b as any)[sortKey]),
    );
  }, [items, sortKey, sortDir]);

  return { sorted, sortKey, sortDir, toggle, setSortKey, setSortDir };
}
