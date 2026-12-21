import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

export interface TabItem<TId extends string = string> {
  id: TId;
  label: ReactNode;
  icon?: LucideIcon;
  count?: ReactNode;
  to?: string;
  end?: boolean;
  disabled?: boolean;
}

interface TabsProps<TId extends string = string> {
  items: TabItem<TId>[];
  value?: TId;
  onValueChange?: (id: TId) => void;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  ariaControls?: string;
  idPrefix?: string;
  className?: string;
}

const BASE =
  'inline-flex shrink-0 items-center border-b-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-50';
const ACTIVE = 'border-accent text-text-primary';
const INACTIVE = 'border-transparent text-text-secondary hover:text-text-primary';
const SIZES: Record<NonNullable<TabsProps['size']>, string> = {
  sm: 'gap-1 px-2.5 py-2 text-xs',
  md: 'gap-2 px-4 py-3 text-sm',
};

export function Tabs<TId extends string = string>({
  items,
  value,
  onValueChange,
  size = 'md',
  ariaLabel,
  ariaControls,
  idPrefix,
  className = '',
}: TabsProps<TId>) {
  const generatedId = useId();
  const listId = idPrefix ?? generatedId;
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (item: TabItem<TId>) => {
    if (!item.to) return item.id === value;
    return item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) return;

    const current = enabled.findIndex((item) => item.id === value);
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    else if (current < 0) next = 0;
    else next = (current + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;

    const target = enabled[next];
    document.getElementById(`${listId}-${target.id}`)?.focus();
    if (target.to) navigate(target.to);
    else onValueChange?.(target.id);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      tabIndex={0}
      className={`flex items-center gap-1 overflow-x-auto border-b border-border ${className}`}
      onKeyDown={handleKeyDown}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        const tabClass = `${BASE} ${SIZES[size]} ${active ? ACTIVE : INACTIVE}`;
        const content = (
          <>
            {Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
            <span>{item.label}</span>
            {item.count !== undefined && <span className="text-text-muted">{item.count}</span>}
          </>
        );

        if (item.to) {
          return (
            <NavLink
              key={item.id}
              id={`${listId}-${item.id}`}
              to={item.to}
              end={item.end}
              role="tab"
              aria-selected={active}
              aria-controls={ariaControls}
              aria-disabled={item.disabled || undefined}
              className={tabClass}
              onClick={() => onValueChange?.(item.id)}
            >
              {content}
            </NavLink>
          );
        }

        return (
          <button
            key={item.id}
            id={`${listId}-${item.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={ariaControls}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onValueChange?.(item.id)}
            className={tabClass}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
