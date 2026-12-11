interface PrimarySecondaryProps {
  primary: string;
  secondary?: string | null;
  mono?: boolean;
}

export function PrimarySecondary({ primary, secondary, mono = false }: PrimarySecondaryProps) {
  return (
    <div
      className="flex min-w-0 flex-col gap-0.5"
      title={secondary ? `${primary} · ${secondary}` : primary}
    >
      <span
        className={`truncate text-[13px] font-medium text-text-primary ${mono ? 'font-mono' : ''}`}
      >
        {primary}
      </span>
      {secondary ? (
        <span className={`truncate text-[11px] text-text-secondary ${mono ? 'font-mono' : ''}`}>
          {secondary}
        </span>
      ) : null}
    </div>
  );
}

interface TimestampCellProps {
  value: string;
  locale: string;
}

export function TimestampCell({ value, locale }: TimestampCellProps) {
  const date = new Date(value);
  const valid = !Number.isNaN(date.getTime());
  const day = valid
    ? date.toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
    : value;
  const time = valid
    ? date.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '';

  return (
    <time
      dateTime={valid ? date.toISOString() : undefined}
      className="flex min-w-0 flex-col gap-0.5 tabular-nums"
    >
      <span className="truncate text-[13px] text-text-primary">{day}</span>
      {time ? <span className="truncate text-[11px] text-text-secondary">{time}</span> : null}
    </time>
  );
}

export function shortId(value: string | null | undefined) {
  if (!value) return null;
  return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

interface NetworkCellProps {
  ip: string | null;
  userAgent?: string | null;
}

export function NetworkCell({ ip, userAgent }: NetworkCellProps) {
  return (
    <div
      className="flex min-w-0 flex-col gap-0.5"
      title={userAgent ? `${ip ?? ''} · ${userAgent}` : (ip ?? '')}
    >
      <span className="truncate font-mono text-xs text-text-primary">{ip ?? '—'}</span>
      {userAgent ? (
        <span className="truncate text-[11px] text-text-secondary">{userAgent}</span>
      ) : null}
    </div>
  );
}
