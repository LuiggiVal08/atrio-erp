import { useRef, useCallback, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronUp, ChevronDown, ChevronsUpDown, Inbox } from 'lucide-react';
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
}: VirtualGridProps<T>) {
  const { t } = useTranslation();
  const parentRef = useRef<HTMLDivElement>(null);

  const shouldVirtualize = scrollable && virtualized && data.length > 50;

  const rowVirtualizer = useVirtualizer({
    count: data.length,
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

  const renderSortIcon = useCallback(
    (col: GridColumn<T>) => {
      if (!col.sortable || !onSort) return null;
      if (sortColumn !== col.key)
        return <ChevronsUpDown size={12} className="text-text-secondary" />;
      return sortDirection === 'asc' ? (
        <ChevronUp size={12} className="text-accent" />
      ) : (
        <ChevronDown size={12} className="text-accent" />
      );
    },
    [onSort, sortColumn, sortDirection],
  );

  if (loading) {
    return (
      <div ref={parentRef} style={scrollStyle} className="relative" role="status" aria-busy="true">
        <span className="sr-only">{t('common.loading')}</span>
        <table className="w-full border-collapse" aria-hidden="true">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr>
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
                    className="px-3"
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

  if (!data || data.length === 0) {
    return (
      <div ref={parentRef} style={scrollStyle} className="flex items-center justify-center">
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
    <div ref={parentRef} style={scrollStyle} className="relative">
      <table className="w-full border-collapse">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr>
            {columns.map((col) => (
              <th
                key={String(col.key)}
                scope="col"
                aria-sort={col.sortable && onSort ? (sortColumn === col.key ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                className={`border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-secondary ${col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'}`}
                style={{ width: col.width, minWidth: col.minWidth }}
              >
                {col.sortable && onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort(col.key, sortColumn === col.key && sortDirection === 'asc' ? 'desc' : 'asc')}
                    className="inline-flex items-center gap-1 rounded-sm hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span>{col.label}</span>
                    {renderSortIcon(col)}
                  </button>
                ) : col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shouldVirtualize ? (
            <tr style={{ height: rowVirtualizer.getTotalSize() }}>
              <td colSpan={columns.length} style={{ padding: 0 }}>
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = data[virtualRow.index];
                  return (
                    <div
                      key={virtualRow.index}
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
                        if (e.target === e.currentTarget && e.key === 'Enter') onRowClick?.(row);
                      }}
                      tabIndex={0}
                      role="row"
                    >
                      <div className="absolute left-0 top-0 h-full w-0.5 scale-y-0 bg-accent transition-transform duration-150 group-hover:scale-y-100" />
                      {columns.map((col) => (
                        <div
                          key={String(col.key)}
                          className={`flex items-center px-3 text-[13px] text-text-primary ${
                            col.align === 'right'
                              ? 'justify-end'
                              : col.align === 'center'
                                ? 'justify-center'
                                : ''
                          }`}
                          style={{
                            width: col.width || `${100 / columns.length}%`,
                            minWidth: col.minWidth,
                          }}
                        >
                          {col.render
                            ? col.render(row[col.key as keyof T], row)
                            : String(row[col.key as keyof T] ?? '')}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </td>
            </tr>
          ) : (
            data.map((row, i) => (
              <tr
                key={i}
                className={`group relative cursor-pointer border-b border-border transition-colors hover:bg-surface-hover hover:shadow-[inset_2px_0_0_0_var(--accent-main)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${getRowClassName?.(row) ?? ''}`}
                onClick={() => onRowClick?.(row)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && e.key === 'Enter') onRowClick?.(row);
                }}
                tabIndex={0}
                role="row"
              >
                {columns.map((col) => (
                  <td
                    key={String(col.key)}
                    className={`px-3 py-2 text-[13px] text-text-primary ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : ''
                    }`}
                    style={{ width: col.width, minWidth: col.minWidth }}
                  >
                    {col.render
                      ? col.render(row[col.key as keyof T], row)
                      : String(row[col.key as keyof T] ?? '')}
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
