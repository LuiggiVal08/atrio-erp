import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackdropAtmosphere } from '@/core/components/BackdropAtmosphere';
import { ThemeSwitcher } from '@/core/components/ThemeSwitcher';
import { useThemeStore } from '@/core/store/theme-store';

vi.mock('@heroui/react', () => ({
  Tooltip: Object.assign(({ children }: { children?: React.ReactNode }) => <>{children}</>, {
    Trigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    Content: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    Arrow: () => null,
  }),
}));

describe('ThemeSwitcher and BackdropAtmosphere', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    localStorage.clear();
    useThemeStore.getState().setMode('dark');
    useThemeStore.getState().setPrimary('blue');
    useThemeStore.getState().setSecondary('coral');
    useThemeStore.getState().setBackdrop('neutral');
  });

  it('defaults to neutral backdrop and renders no ambient shapes', () => {
    const { queryByTestId } = render(<BackdropAtmosphere />);

    expect(useThemeStore.getState().backdrop).toBe('neutral');
    expect(document.documentElement.getAttribute('data-backdrop')).toBe('neutral');
    expect(queryByTestId('backdrop-atmosphere')).toBeNull();
  });

  it('switches backdrop between neutral, primary, and secondary from ThemeSwitcher', () => {
    render(
      <>
        <BackdropAtmosphere />
        <ThemeSwitcher compact />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Personalizar apariencia' }));

    const neutralBtn = screen.getByRole('button', { name: 'Neutro' });
    const primaryBtn = screen.getByRole('button', { name: 'Principal' });
    const secondaryBtn = screen.getByRole('button', { name: 'Secundario' });

    expect(neutralBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('backdrop-atmosphere')).toBeNull();

    fireEvent.click(primaryBtn);
    expect(useThemeStore.getState().backdrop).toBe('primary');
    expect(document.documentElement.getAttribute('data-backdrop')).toBe('primary');
    expect(localStorage.getItem('theme-backdrop')).toBe(JSON.stringify('primary'));
    expect(screen.getByTestId('backdrop-atmosphere')).toHaveAttribute(
      'data-backdrop-source',
      'primary',
    );

    fireEvent.click(secondaryBtn);
    expect(useThemeStore.getState().backdrop).toBe('secondary');
    expect(document.documentElement.getAttribute('data-backdrop')).toBe('secondary');
    expect(localStorage.getItem('theme-backdrop')).toBe(JSON.stringify('secondary'));
    expect(screen.getByTestId('backdrop-atmosphere')).toHaveAttribute(
      'data-backdrop-source',
      'secondary',
    );

    fireEvent.click(neutralBtn);
    expect(useThemeStore.getState().backdrop).toBe('neutral');
    expect(document.documentElement.getAttribute('data-backdrop')).toBe('neutral');
    expect(screen.queryByTestId('backdrop-atmosphere')).toBeNull();
  });
});
