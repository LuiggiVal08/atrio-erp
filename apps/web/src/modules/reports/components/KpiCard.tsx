import { motion } from 'framer-motion';
import { type LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';

import { AnimatedNumber } from '@/core/components/AnimatedNumber';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { formatMoney } from '@/shared/lib/format';

interface KpiCardProps {
  title: string;
  value: string | number;
  change?: number;
  comparisonLabel?: string;
  format?: 'currency' | 'number';
  icon: LucideIcon;
  color?: 'accent' | 'success' | 'warning' | 'error' | 'secondary' | 'neutral';
  featured?: boolean;
  className?: string;
  viz?: 'ring' | 'sparkline' | 'change-bar' | 'none';
  progress?: number;
  series?: number[];
  to?: string;
}

const colorMap = {
  accent: {
    bg: 'bg-accent/10',
    text: 'text-accent',
    icon: 'text-accent',
  },
  success: {
    bg: 'bg-success/10',
    text: 'text-success',
    icon: 'text-success',
  },
  warning: {
    bg: 'bg-warning/10',
    text: 'text-warning',
    icon: 'text-warning',
  },
  error: {
    bg: 'bg-error/10',
    text: 'text-error',
    icon: 'text-error',
  },
  secondary: {
    bg: 'bg-accent-secondary-alpha',
    text: 'text-accent-secondary',
    icon: 'text-accent-secondary',
  },
  neutral: {
    bg: 'bg-surface-hover',
    text: 'text-text-secondary',
    icon: 'text-text-primary',
  },
};

function KpiCardComponent({
  title,
  value,
  change,
  comparisonLabel = 'vs período anterior',
  format = 'currency',
  icon: Icon,
  color = 'accent',
  featured = false,
  className = '',
  viz,
  progress,
  series,
  to,
}: KpiCardProps) {
  const colors = colorMap[color];
  const baseCurrency = useBaseCurrency();

  const showRing = viz === 'ring' || (viz === undefined && progress !== undefined);
  const showSpark =
    viz === 'sparkline' ||
    (viz === undefined && progress === undefined && series !== undefined && series.length > 1);
  const showChangeBar = viz === 'change-bar' || (viz === undefined && change !== undefined);

  const cardClasses = `flex min-h-36 flex-col gap-2 rounded-2xl border p-4 ${
    featured
      ? 'border-featured-border bg-featured ring-1 ring-accent-secondary/20 shadow-[0_0_0_1px_var(--accent-secondary-alpha),0_12px_32px_-16px_var(--accent-secondary-glow)]'
      : 'border-border bg-surface'
  }`;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span
          title={title}
          className={`min-w-0 truncate text-xs font-medium ${featured ? 'text-accent-secondary' : 'text-text-secondary'}`}
        >
          {title}
        </span>
        <div className={`shrink-0 rounded-lg p-1.5 ${colors.bg}`}>
          <Icon size={16} className={colors.icon} />
        </div>
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="min-w-0 truncate text-2xl font-bold tabular-nums text-text-primary">
          {typeof value === 'number' ? (
            <AnimatedNumber
              value={value}
              format={(v) =>
                format === 'currency'
                  ? formatMoney(v, baseCurrency)
                  : Math.round(v).toLocaleString('es-VE')
              }
            />
          ) : (
            value
          )}
        </span>
        {showRing && progress !== undefined && <VizRing value={progress} className={colors.text} />}
        {!showRing && showSpark && <Sparkline series={series ?? []} className={colors.text} />}
      </div>
      {change !== undefined && (
        <div className="flex min-w-0 items-center gap-1">
          <span
            className={`shrink-0 text-xs font-medium ${
              change >= 0 ? 'text-success' : 'text-error'
            }`}
          >
            {change >= 0 ? '↑' : '↓'} {Math.abs(change).toFixed(1)}%
          </span>
          <span title={comparisonLabel} className="min-w-0 truncate text-xs text-text-secondary">
            {comparisonLabel}
          </span>
          {showChangeBar && <ChangeBar change={change} />}
        </div>
      )}
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        aria-label={`${title}: ver detalle`}
        className={`group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className={`${cardClasses} h-full transition-colors group-hover:border-accent/60`}
        >
          {content}
        </motion.div>
      </Link>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className={`${cardClasses} ${className}`}
    >
      {content}
    </motion.div>
  );
}

function ChangeBar({ change }: { change: number }) {
  const magnitude = Math.min(Math.abs(change), 100);
  return (
    <span
      aria-hidden="true"
      className="relative ml-auto h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-surface-hover"
    >
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border-light" />
      <span
        className={`absolute inset-y-0 ${change >= 0 ? 'left-1/2 bg-success' : 'right-1/2 bg-error'}`}
        style={{ width: `${(magnitude / 100) * 50}%` }}
      />
    </span>
  );
}

function VizRing({ value, className }: { value: number; className: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  const size = 40;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${Math.round(clamped)}%`}
      className={`shrink-0 ${className}`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.15}
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

function Sparkline({ series, className }: { series: number[]; className: string }) {
  if (series.length < 2) return null;
  const width = 52;
  const height = 20;
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const points = series
    .map((point, index) => {
      const x = (index / (series.length - 1)) * width;
      const y = height - ((point - min) / span) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Tendencia"
      className={`shrink-0 ${className}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const KpiCard = memo(KpiCardComponent);
