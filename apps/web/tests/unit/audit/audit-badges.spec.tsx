import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ActionBadge,
  KindBadge,
  SeverityBadge,
  StatusBadge,
} from '@/modules/audit/components/AuditBadges';
import { PrimarySecondary, TimestampCell, shortId } from '@/modules/audit/components/AuditCells';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() ?? key, locale: 'es-ES' }),
}));

afterEach(() => cleanup());

describe('AuditBadges', () => {
  it('encodes each action with its own label and tone', () => {
    const { container } = render(
      <>
        <ActionBadge action="CREATE" />
        <ActionBadge action="UPDATE" />
        <ActionBadge action="DELETE" />
      </>,
    );

    expect(screen.getByText('CREATE').parentElement).toHaveClass('text-success');
    expect(screen.getByText('UPDATE').parentElement).toHaveClass('text-accent');
    expect(screen.getByText('DELETE').parentElement).toHaveClass('text-error');
    expect(container.querySelectorAll('svg').length).toBe(3);
  });

  it('encodes status and severity with tone and icon', () => {
    render(
      <>
        <StatusBadge status="FAILED" />
        <StatusBadge status="LOCKED" />
        <SeverityBadge severity="WARN" />
        <SeverityBadge severity="ERROR" />
      </>,
    );

    expect(screen.getByText('FAILED').parentElement).toHaveClass('text-error');
    expect(screen.getByText('LOCKED').parentElement).toHaveClass('text-warning');
    expect(screen.getByText('WARN').parentElement).toHaveClass('text-warning');
    expect(screen.getByText('ERROR').parentElement).toHaveClass('text-error');
  });

  it('falls back to a neutral badge for unknown values', () => {
    render(<KindBadge kind="CUSTOM" />);
    expect(screen.getByText('CUSTOM').parentElement).toHaveClass('text-text-secondary');
  });
});

describe('AuditCells', () => {
  it('renders primary and secondary lines with a full-value title', () => {
    render(<PrimarySecondary primary="Product" secondary="ID 123e4567" />);

    expect(screen.getByText('Product')).toBeInTheDocument();
    expect(screen.getByText('ID 123e4567')).toBeInTheDocument();
    expect(screen.getByTitle('Product · ID 123e4567')).toBeInTheDocument();
  });

  it('splits timestamps into date and time', () => {
    const { container } = render(<TimestampCell value="2026-01-01T10:42:15Z" locale="es-ES" />);

    expect(container.querySelector('time')).toHaveAttribute('datetime');
    expect(container.textContent).toContain('01/01/2026');
    expect(container.querySelectorAll('span')[1].textContent).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it('shortens long identifiers', () => {
    expect(shortId('123e4567-e89b-12d3-a456-426614174000')).toBe('123e4567…4000');
    expect(shortId(null)).toBeNull();
  });
});
