const buildFilter = (variant: 'isologo' | 'logotipo', edgeColor: string) => {
  const edge = `color-mix(in srgb, ${edgeColor} 30%, transparent)`;
  const elevation = 'drop-shadow(0 12px 40px rgba(0,0,0,0.22))';
  if (variant === 'isologo') return elevation;
  return [
    `drop-shadow(0.75px 0 0 ${edge})`,
    `drop-shadow(-0.75px 0 0 ${edge})`,
    `drop-shadow(0 0.75px 0 ${edge})`,
    `drop-shadow(0 -0.75px 0 ${edge})`,
    elevation,
  ].join(' ');
};

interface BrandLockupProps {
  showErp?: boolean;
  className?: string;
}

export function BrandLockup({ showErp = true, className = '' }: BrandLockupProps) {
  return (
    <span
      aria-label="Atrio ERP"
      className={`inline-flex shrink-0 items-center whitespace-nowrap font-brand font-medium tracking-tight text-text-primary ${className}`}
    >
      <span
        className={`relative inline-flex size-8 shrink-0 items-center justify-center overflow-hidden`}
      >
        <img
          src="/logos/isologo.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ filter: buildFilter('isologo', 'currentColor') }}
          className={`object-contain`}
        />
      </span>
      <img
        src="/logos/logotipo.svg"
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ filter: buildFilter('logotipo', 'currentColor') }}
        className={`w-auto shrink-0 object-contain h-5`}
      />
      {showErp ? <span className={`leading-none `}>ERP</span> : null}
    </span>
  );
}
