import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronUp, ChevronDown, ChevronsUpDown, Inbox } from 'lucide-react';
import { useRef, useCallback, useMemo, useEffect, useState } from 'react';

import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export interface GridColumn<T> {
  key: keyof T | string;
  label: string;
  width?: number | string;
  minWidth?: number;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  render?: (value: unknown, row: T) => React.ReactNode;
}

export interface VirtualGridSelection<T> {
  getRowKey: (row: T) => string;
  isSelected: (row: T) => boolean;
  onToggleRow: (row: T) => void;
  onToggleAll: (rows: T[]) => void;
  selectAllLabel?: string;
  getRowLabel?: (row: T) => string;
}

interface VirtualGridProps<T> {
  data: T[];
  columns: GridColumn<T>[];
  rowHeight?: number;
  overscan?: number;
  maxHeight?: number | '100%';
  onRowClick?: (row: T) => void;
  getRowClassName?: (row: T) => string;
  onSort?: (column: keyof T | string, direction: 'asc' | 'desc') => void;
  sortColumn?: keyof T | string;
  sortDirection?: 'asc' | 'desc';
  loading?: boolean;
  emptyMessage?: string;
  emptyActionLabel?: string;
  emptyAction?: () => void;
  virtualized?: boolean;
  scrollable?: boolean;
  selection?: VirtualGridSelection<T>;
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  label: string;
  disabled?: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      aria-label={label}
      className="h-4 w-4 rounded border-border accent-accent"
    />
  );
}

export function VirtualGrid<T extends Record<string, any>>({
  data,
  columns,
  rowHeight = 48,
  overscan = 10,
  maxHeight = '100%',
  onRowClick,
  getRowClassName,
  onSort,
  sortColumn,
  sortDirection,
  loading,
  emptyMessage,
  emptyActionLabel,
  emptyAction,
  virtualized = true,
  scrollable = true,
  selection,
}: VirtualGridProps<T>) {
  const { t } = useTranslation();
  const parentRef = useRef<HTMLDivElement>(null);
  const [internalSortColumn, setInternalSortColumn] = useState<keyof T | string | null>(null);
  const [internalSortDirection, setInternalSortDirection] = useState<'asc' | 'desc'>('asc');

  const activeSortColumn = sortColumn ?? internalSortColumn ?? undefined;
  const activeSortDirection = sortDirection ?? internalSortDirection;

  const sortedData = useMemo(() => {
    if (onSort || !activeSortColumn) return data;
    const dir = activeSortDirection === 'asc' ? 1 : -1;
    return [...data].sort(
      (a, b) =>
        dir * compareSortValues(a[activeSortColumn as keyof T], b[activeSortColumn as keyof T]),
    );
  }, [data, onSort, activeSortColumn, activeSortDirection]);

  const displayData = sortedData;
  const shouldVirtualize = scrollable && virtualized && displayData.length > 50;

  const selectedCount = selection ? displayData.filter(selection.isSelected).length : 0;
  const allSelected = Boolean(
    selection && displayData.length > 0 && selectedCount === displayData.length,
  );
  const someSelected = selectedCount > 0 && !allSelected;
  const selectAllLabel = selection?.selectAllLabel ?? t('common.select');

  const renderSelectionCheckbox = (row: T) =>
    selection ? (
      <input
        type="checkbox"
        checked={selection.isSelected(row)}
        aria-label={selection.getRowLabel?.(row) ?? t('common.select')}
        onClick={(event) => event.stopPropagation()}
        onChange={() => selection.onToggleRow(row)}
        className="h-4 w-4 rounded border-border accent-accent"
      />
    ) : null;

  const renderCell = (col: GridColumn<T>, row: T) => {
    const raw = row[col.key as keyof T];
    if (col.render) return col.render(raw, row);
    const text = String(raw ?? '');
    return (
      <span className="block min-w-0 truncate" title={text.length > 14 ? text : undefined}>
        {text}
      </span>
    );
  };

  const rowVirtualizer = useVirtualizer({
    count: displayData.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan,
    enabled: shouldVirtualize,
  });

  const style = useMemo(() => {
    if (!scrollable) return {};
    return maxHeight === '100%' ? { flex: 1, minHeight: 0 } : { maxHeight };
  }, [maxHeight, scrollable]);

  const scrollStyle = { ...style, overflow: scrollable ? ('auto' as const) : ('visible' as const) };

  const isSortable = useCallback((col: GridColumn<T>) => {
    if (col.sortable === false) return false;
    if (col.key === 'actions' || col.key === 'select') return false;
    return col.sortable === true || typeof col.key === 'string';
  }, []);

  const handleSort = useCallback(
    (col: GridColumn<T>) => {
      if (!isSortable(col)) return;
      const nextDirection =
        activeSortColumn === col.key && activeSortDirection === 'asc' ? 'desc' : 'asc';
      if (onSort) {
        onSort(col.key, nextDirection);
        return;
      }
      setInternalSortColumn(col.key);
      setInternalSortDirection(nextDirection);
    },
    [activeSortColumn, activeSortDirection, onSort, isSortable],
  );

  const renderSortIcon = useCallback(
    (col: GridColumn<T>) => {
      if (!isSortable(col)) return null;
      if (activeSortColumn !== col.key)
        return <ChevronsUpDown size={12} className="text-text-secondary" />;
      return activeSortDirection === 'asc' ? (
        <ChevronUp size={12} className="text-accent" />
      ) : (
        <ChevronDown size={12} className="text-accent" />
      );
    },
    [activeSortColumn, activeSortDirection, isSortable],
  );

  if (loading) {
    return (
      <div
        ref={parentRef}
        style={scrollStyle}
        className="relative overflow-x-auto rounded-xl border border-border bg-surface"
        aria-busy="true"
        aria-label={t('common.loading')}
      >
        <table className="w-full min-w-full border-collapse text-left text-sm" aria-hidden="true">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr>
              {selection && (
                <th scope="col" className="w-10 border-b border-border px-4 py-3 text-left">
                  <SelectAllCheckbox
                    checked={false}
                    indeterminate={false}
                    label={selectAllLabel}
                    disabled
                    onChange={() => {}}
                  />
                </th>
              )}
              {columns.map((col) => (
                <th
                  key={String(col.key)}
                  className={`border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-secondary ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  }`}
                  style={{ width: col.width, minWidth: col.minWidth }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }).map((_, rowIndex) => (
              <tr key={rowIndex} className="border-b border-border" style={{ height: rowHeight }}>
                {columns.map((col, colIndex) => (
                  <td
                    key={String(col.key)}
                    className="px-4 py-3"
                    style={{ width: col.width, minWidth: col.minWidth }}
                  >
                    <Skeleton
                      variant="text"
                      height={12}
                      width={`${50 + ((rowIndex * 17 + colIndex * 29) % 45)}%`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (!displayData || displayData.length === 0) {
    return (
      <div
        ref={parentRef}
        style={scrollStyle}
        className="flex items-center justify-center rounded-xl border border-border bg-surface"
      >
        <EmptyState
          message={emptyMessage || t('common.noResults')}
          icon={<Inbox size={32} className="text-text-secondary" />}
          actionLabel={emptyActionLabel}
          onAction={emptyAction}
        />
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      style={scrollStyle}
      className="relative overflow-x-auto rounded-xl border border-border bg-surface"
    >
      <table className="w-full min-w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr>
            {selection && (
              <th scope="col" className="w-10 border-b border-border px-4 py-3 text-left">
                <SelectAllCheckbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  label={selectAllLabel}
                  onChange={() => selection.onToggleAll(displayData)}
                />
              </th>
            )}
            {columns.map((col) => (
              <th
                key={String(col.key)}
                scope="col"
                aria-sort={
                  isSortable(col)
                    ? activeSortColumn === col.key
                      ? activeSortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                    : undefined
                }
                className={`border-b border-border px-4 py-3 text-xs font-semibold text-text-secondary ${col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'}`}
                style={{ width: col.width, minWidth: col.minWidth }}
              >
                {isSortable(col) ? (
                  <button
                    type="button"
                    onClick={() => handleSort(col)}
                    className={`inline-flex items-center gap-1 rounded-sm hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${col.align === 'right' ? 'ml-auto' : ''}`}
                  >
                    <span>{col.label}</span>
                    {renderSortIcon(col)}
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shouldVirtualize ? (
            <tr style={{ height: rowVirtualizer.getTotalSize() }}>
              <td colSpan={columns.length + (selection ? 1 : 0)} style={{ padding: 0 }}>
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = data[virtualRow.index];
                  return (
                    <button
                      type="button"
                      key={selection ? selection.getRowKey(row) : virtualRow.index}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: rowHeight,
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                      className={`group relative flex cursor-pointer border-b border-border hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${getRowClassName?.(row) ?? ''}`}
                      onClick={() => onRowClick?.(row)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick?.(row);
                        }
                      }}
                      tabIndex={0}
                    >
                      <div className="absolute left-0 top-0 h-full w-0.5 scale-y-0 bg-accent transition-transform duration-150 group-hover:scale-y-100" />
                      {selection && (
                        <div className="flex w-10 shrink-0 items-center px-3">
                          {renderSelectionCheckbox(row)}
                        </div>
                      )}
                      {columns.map((col) => (
                        <div
                          key={String(col.key)}
                          className={`flex min-w-0 items-center px-3 text-[13px] text-text-primary ${
                            col.align === 'right'
                              ? 'justify-end tabular-nums'
                              : col.align === 'center'
                                ? 'justify-center tabular-nums'
                                : ''
                          }`}
                          style={{
                            width: col.width || `${100 / columns.length}%`,
                            minWidth: col.minWidth,
                          }}
                        >
                          {renderCell(col, row)}
                        </div>
                      ))}
                    </button>
                  );
                })}
              </td>
            </tr>
          ) : (
            displayData.map((row, i) => (
              <tr
                key={selection ? selection.getRowKey(row) : i}
                className={`group relative cursor-pointer border-b border-border transition-colors hover:bg-surface-hover hover:shadow-[inset_2px_0_0_0_var(--accent-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${getRowClassName?.(row) ?? ''}`}
                onClick={() => onRowClick?.(row)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && e.key === 'Enter') onRowClick?.(row);
                }}
                tabIndex={0}
              >
                {selection && <td className="w-10 px-3">{renderSelectionCheckbox(row)}</td>}
                {columns.map((col) => (
                  <td
                    key={String(col.key)}
                    className={`px-3 py-2 text-[13px] text-text-primary ${
                      col.align === 'right'
                        ? 'text-right tabular-nums'
                        : col.align === 'center'
                          ? 'text-center tabular-nums'
                          : ''
                    }`}
                    style={{ width: col.width, minWidth: col.minWidth }}
                  >
                    {renderCell(col, row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
