import { memo } from 'react';
import { motion } from 'framer-motion';
import { type LucideIcon } from 'lucide-react';
import { AnimatedNumber } from '@/core/components/AnimatedNumber';
import { formatMoney } from '@/shared/lib/format';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

interface KpiCardProps {
  title: string;
  value: string | number;
  change?: number;
  comparisonLabel?: string;
  format?: 'currency' | 'number';
  icon: LucideIcon;
  color?: 'accent' | 'success' | 'warning' | 'error' | 'secondary';
  featured?: boolean;
  className?: string;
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
}: KpiCardProps) {
  const colors = colorMap[color];
  const baseCurrency = useBaseCurrency();

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex min-h-36 flex-col gap-2 rounded-2xl border bg-surface p-4 ${className} ${
        featured
          ? 'border-accent-secondary/40 ring-1 ring-accent-secondary/20 shadow-[0_0_0_1px_var(--accent-secondary-alpha),0_12px_32px_-16px_var(--accent-secondary-glow)]'
          : 'border-white/10'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className={`text-xs font-medium ${featured ? 'text-accent-secondary' : 'text-text-secondary'}`}>{title}</span>
        <div className={`rounded-lg p-1.5 ${colors.bg}`}>
          <Icon size={16} className={colors.icon} />
        </div>
      </div>
      <span className="text-2xl font-bold text-text-primary">
        {typeof value === 'number' ? (
          <AnimatedNumber
            value={value}
            format={(v) => format === 'currency' ? formatMoney(v, baseCurrency) : Math.round(v).toLocaleString('es-VE')}
          />
        ) : (
          value
        )}
      </span>
      {change !== undefined && (
        <div className="flex items-center gap-1">
          <span
            className={`text-xs font-medium ${
              change >= 0 ? 'text-success' : 'text-error'
            }`}
          >
            {change >= 0 ? '↑' : '↓'} {Math.abs(change).toFixed(1)}%
          </span>
          <span className="text-xs text-text-secondary">{comparisonLabel}</span>
        </div>
      )}
    </motion.div>
  );
}

export const KpiCard = memo(KpiCardComponent);
