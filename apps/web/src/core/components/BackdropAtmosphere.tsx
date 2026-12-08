import { useThemeStore } from '@/core/store/theme-store';

/**
 * Renders subtle ambient radial washes and architectural geometric accents
 * behind the workspace shell when a non-neutral canvas backdrop is selected.
 */
export function BackdropAtmosphere() {
  const backdrop = useThemeStore((state) => state.backdrop);

  if (backdrop === 'neutral') {
    return null;
  }

  return (
    <div
      data-testid="backdrop-atmosphere"
      data-backdrop-source={backdrop}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      {/* Primary top-left radial wash behind navigation chrome */}
      <div
        className="absolute -left-36 -top-40 h-[34rem] w-[44rem] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--backdrop-accent) 18%, transparent) 0%, color-mix(in srgb, var(--backdrop-accent) 6%, transparent) 46%, transparent 74%)',
        }}
      />

      {/* Secondary bottom-right radial wash for diagonal balance */}
      <div
        className="absolute -bottom-44 -right-32 h-[36rem] w-[44rem] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 65% 65%, color-mix(in srgb, var(--backdrop-accent) 14%, transparent) 0%, color-mix(in srgb, var(--backdrop-accent) 4%, transparent) 48%, transparent 76%)',
        }}
      />

      {/* Subtle masked dot-grid texture in the upper-left corner */}
      <div
        className="absolute left-0 top-0 h-[28rem] w-[36rem]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--backdrop-accent) 18%, transparent) 1px, transparent 0)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at 18% 18%, black 0%, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 18% 18%, black 0%, transparent 70%)',
        }}
      />

      {/* Subtle architectural geometric outlines */}
      <div
        className="absolute -right-24 -top-24 size-[28rem] rounded-full border"
        style={{
          borderColor: 'color-mix(in srgb, var(--backdrop-accent) 14%, transparent)',
          background:
            'radial-gradient(circle at center, color-mix(in srgb, var(--backdrop-accent) 5%, transparent) 0%, transparent 70%)',
        }}
      />
      <div
        className="absolute bottom-[10%] left-[8%] size-56 rotate-12 rounded-[36px] border"
        style={{
          borderColor: 'color-mix(in srgb, var(--backdrop-accent) 11%, transparent)',
        }}
      />
      <div
        className="absolute right-[14%] top-[20%] size-32 -rotate-6 rounded-3xl border"
        style={{
          borderColor: 'color-mix(in srgb, var(--backdrop-accent) 9%, transparent)',
        }}
      />
    </div>
  );
}
