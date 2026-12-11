import type { LucideIcon } from 'lucide-react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Circle,
  Info,
  Lock,
  LogIn,
  Pencil,
  Plus,
  ScrollText,
  Server,
  Trash2,
  X,
} from 'lucide-react';

import { useTranslation } from '@/shared/hooks/useTranslation';

type Tone = 'neutral' | 'success' | 'accent' | 'warning' | 'error';

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'border-border bg-surface-hover text-text-secondary',
  success: 'border-success/25 bg-success/10 text-success',
  accent: 'border-accent/25 bg-accent/10 text-accent',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  error: 'border-error/25 bg-error/10 text-error',
};

interface BadgeConfig {
  icon: LucideIcon;
  tone: Tone;
}

const ACTION: Record<string, BadgeConfig> = {
  CREATE: { icon: Plus, tone: 'success' },
  UPDATE: { icon: Pencil, tone: 'accent' },
  DELETE: { icon: Trash2, tone: 'error' },
};

const KIND: Record<string, BadgeConfig> = {
  AUDIT: { icon: ScrollText, tone: 'accent' },
  LOGIN: { icon: LogIn, tone: 'success' },
  SYSTEM: { icon: Server, tone: 'warning' },
};

const STATUS: Record<string, BadgeConfig> = {
  SUCCESS: { icon: Check, tone: 'success' },
  FAILED: { icon: X, tone: 'error' },
  LOCKED: { icon: Lock, tone: 'warning' },
};

const SEVERITY: Record<string, BadgeConfig> = {
  INFO: { icon: Info, tone: 'accent' },
  WARN: { icon: AlertTriangle, tone: 'warning' },
  ERROR: { icon: AlertCircle, tone: 'error' },
};

function useLabel(group: string, value: string) {
  const { t } = useTranslation();
  const key = `audit.badges.${group}.${value}`;
  const label = t(key);
  return label === key ? value : label;
}

function Badge({ group, value, config }: { group: string; value: string; config: BadgeConfig }) {
  const label = useLabel(group, value);
  const Icon = config.icon;

  return (
    <span
      title={value}
      className={`inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASS[config.tone]}`}
    >
      <Icon size={12} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function badgeFor(map: Record<string, BadgeConfig>, value: string | null | undefined): BadgeConfig {
  return (value && map[value]) || { icon: Circle, tone: 'neutral' };
}

export function ActionBadge({ action }: { action: string }) {
  return <Badge group="action" value={action} config={badgeFor(ACTION, action)} />;
}

export function KindBadge({ kind }: { kind: string }) {
  return <Badge group="kind" value={kind} config={badgeFor(KIND, kind)} />;
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge group="status" value={status} config={badgeFor(STATUS, status)} />;
}

export function SeverityBadge({ severity }: { severity: string }) {
  return <Badge group="severity" value={severity} config={badgeFor(SEVERITY, severity)} />;
}
