import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'neutral' | 'error' | 'warning' | 'info' | 'accent';

const toneMap: Record<StatusTone, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  neutral: 'border-border bg-surface-hover text-text-secondary',
  error: 'border-error/30 bg-error/10 text-error',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  info: 'border-info/30 bg-info/10 text-info',
  accent: 'border-accent/30 bg-accent/10 text-accent',
};

const dotMap: Record<StatusTone, string> = {
  success: 'bg-success',
  neutral: 'bg-text-muted',
  error: 'bg-error',
  warning: 'bg-warning',
  info: 'bg-info',
  accent: 'bg-accent',
};

export function StatusPill({
  tone = 'neutral',
  dot = false,
  className = '',
  children,
}: {
  tone?: StatusTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${toneMap[tone]} ${className}`}
    >
      {dot && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dotMap[tone]}`} />}
      {children}
    </span>
  );
}
