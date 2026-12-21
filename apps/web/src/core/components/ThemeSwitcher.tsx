import { Tooltip } from '@heroui/react';
import { Palette, Monitor, Moon, Sun, Check } from 'lucide-react';
import { useState } from 'react';

import {
  useThemeStore,
  accentOptions,
  type AccentId,
  type BackdropMode,
  type ThemeMode,
} from '@/core/store/theme-store';

interface ThemeSwitcherProps {
  compact?: boolean;
}

function Swatch({
  color,
  selected,
  onClick,
  label,
}: {
  color: string;
  selected: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={`relative flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 ${
        selected ? 'ring-2 ring-offset-2 ring-offset-overlay' : 'ring-1 ring-border'
      }`}
      style={{ backgroundColor: color, ['--tw-ring-color' as any]: selected ? color : undefined }}
    >
      {selected && <Check size={12} className="text-white drop-shadow-sm" aria-hidden="true" />}
    </button>
  );
}

export function ThemeSwitcher({ compact = false }: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const { mode, primary, secondary, backdrop, setMode, setPrimary, setSecondary, setBackdrop } =
    useThemeStore();

  const modes: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Claro', icon: Sun },
    { id: 'dark', label: 'Oscuro', icon: Moon },
    { id: 'system', label: 'Sistema', icon: Monitor },
  ];

  const primaryColor = accentOptions.find((o) => o.id === primary)?.color;
  const secondaryColor = accentOptions.find((o) => o.id === secondary)?.color;
  const backdropOptions: { id: BackdropMode; label: string; dotColor?: string }[] = [
    { id: 'neutral', label: 'Neutro' },
    { id: 'primary', label: 'Principal', dotColor: primaryColor },
    { id: 'secondary', label: 'Secundario', dotColor: secondaryColor },
  ];

  return (
    <div className="relative">
      <Tooltip delay={0}>
        <Tooltip.Trigger>
          <button
            type="button"
            aria-label="Personalizar apariencia"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className={
              compact
                ? 'flex h-11 w-11 items-center justify-center rounded-full border border-border/80 bg-overlay/85 text-text-secondary shadow-[0_12px_40px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-colors hover:bg-surface-hover hover:text-text-primary'
                : 'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors'
            }
          >
            <Palette size={16} />
            {!compact && <span className="hidden sm:inline">Personalizar</span>}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Content showArrow offset={4}>
          <Tooltip.Arrow />
          <span className="text-xs">Personalizar apariencia</span>
        </Tooltip.Content>
      </Tooltip>
      {open && (
        <>
          <button
            type="button"
            aria-label="Cerrar selector de tema"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full z-20 mt-1 w-72 rounded-xl border border-border bg-overlay p-3 shadow-2xl">
            <div className="mb-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Modo
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                {modes.map((m) => {
                  const Icon = m.icon;
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setMode(m.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-accent-alpha text-accent shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Icon size={13} />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-3 border-t border-border pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Color principal
                </span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: accentOptions.find((o) => o.id === primary)?.color }}
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {accentOptions.map((opt) => (
                  <Swatch
                    key={opt.id}
                    color={opt.color}
                    label={opt.label}
                    selected={primary === opt.id}
                    onClick={() => setPrimary(opt.id as AccentId)}
                  />
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Color secundario
                </span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: accentOptions.find((o) => o.id === secondary)?.color }}
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {accentOptions.map((opt) => (
                  <Swatch
                    key={opt.id}
                    color={opt.color}
                    label={opt.label}
                    selected={secondary === opt.id}
                    onClick={() => setSecondary(opt.id as AccentId)}
                  />
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-snug text-text-muted">
                Para destacar elementos fuera de lo cotidiano (ej. la card más importante).
              </p>
            </div>

            <div className="mt-3 border-t border-border pt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Fondo
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
                {backdropOptions.map((opt) => {
                  const active = backdrop === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBackdrop(opt.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-accent-alpha text-accent shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full border border-border"
                        style={{ backgroundColor: opt.dotColor ?? 'var(--bg-canvas)' }}
                        aria-hidden="true"
                      />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] leading-snug text-text-muted">
                Neutro sin distracciones, o un sutil radial con formas del acento elegido detrás de
                la interfaz.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
