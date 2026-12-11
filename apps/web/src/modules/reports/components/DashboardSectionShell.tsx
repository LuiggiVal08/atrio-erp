import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import type { ReactNode } from 'react';

import type { DashboardSection } from '../store/reports-store';

interface DashboardSectionShellProps {
  id: DashboardSection;
  title: string;
  icon: ReactNode;
  width: number;
  widthOptions: Array<{ value: number; label: string }>;
  onWidthChange: (width: number) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  children: ReactNode;
}

const controlClass =
  'flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 md:min-h-8 md:min-w-8';

export function DashboardSectionShell({
  id,
  title,
  icon,
  width,
  widthOptions,
  onWidthChange,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  children,
}: DashboardSectionShellProps) {
  return (
    <section data-section={id} className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex items-center gap-1.5">
        <button
          type="button"
          className={`dashboard-drag-handle ${controlClass} cursor-grab active:cursor-grabbing`}
          aria-label={`Reordenar ${title}`}
        >
          <GripVertical size={16} />
        </button>
        <span className="text-text-muted" aria-hidden="true">
          {icon}
        </span>
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <div className="ml-auto flex items-center gap-1">
          <select
            aria-label={`Ancho de ${title}`}
            value={width}
            onChange={(event) => onWidthChange(Number(event.target.value))}
            className="h-8 w-28 shrink-0 rounded-lg border border-border bg-surface px-2 text-[10px] font-medium text-text-primary focus:border-accent focus:outline-none"
          >
            {widthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={controlClass}
            onClick={onMoveUp}
            disabled={!canMoveUp}
            aria-label={`Mover ${title} arriba`}
          >
            <ChevronUp size={16} />
          </button>
          <button
            type="button"
            className={controlClass}
            onClick={onMoveDown}
            disabled={!canMoveDown}
            aria-label={`Mover ${title} abajo`}
          >
            <ChevronDown size={16} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}
