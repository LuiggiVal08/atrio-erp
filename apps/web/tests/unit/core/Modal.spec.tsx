import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Modal } from '@/core/components/Modal';

const captured = vi.hoisted(() => ({
  root: {} as Record<string, unknown>,
  backdrop: {} as Record<string, unknown>,
}));

let capturedOnOpenChange: ((isOpen: boolean) => void) | undefined;

vi.mock('@heroui/react', () => {
  const withCapture =
    (target: 'root' | 'backdrop', testId: string) =>
    ({ children, ...props }: { children?: React.ReactNode }) => {
      captured[target] = props;
      return <div data-testid={testId}>{children}</div>;
    };

  const passthrough =
    (testId: string) =>
    ({ children }: { children?: React.ReactNode }) => <div data-testid={testId}>{children}</div>;

  return {
    Modal: {
      Root: withCapture('root', 'modal-root'),
      Backdrop: withCapture('backdrop', 'modal-backdrop'),
      Container: passthrough('modal-container'),
      Dialog: passthrough('modal-dialog'),
      Header: passthrough('modal-header'),
      Heading: passthrough('modal-heading'),
      CloseTrigger: passthrough('modal-close'),
      Body: passthrough('modal-body'),
    },
    useOverlayState: (props?: { isOpen?: boolean; onOpenChange?: (isOpen: boolean) => void }) => {
      capturedOnOpenChange = props?.onOpenChange;
      return {
        isOpen: props?.isOpen ?? false,
        setOpen: (isOpen: boolean) => {
          capturedOnOpenChange?.(isOpen);
        },
        open: vi.fn(),
        close: vi.fn(),
        toggle: vi.fn(),
      };
    },
  };
});

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('Modal', () => {
  beforeEach(() => {
    captured.root = {};
    captured.backdrop = {};
  });

  it('does not mount HeroUI scaffolding while closed', () => {
    const { queryByTestId } = render(
      <Modal open={false} onClose={vi.fn()} title="Título">
        <p>Contenido</p>
      </Modal>,
    );

    expect(queryByTestId('modal-root')).toBeNull();
  });

  it('renders a controlled HeroUI Modal.Backdrop without a trigger root', () => {
    const onClose = vi.fn();

    render(
      <Modal open onClose={onClose} title="Título">
        <p>Contenido</p>
      </Modal>,
    );

    expect(captured.root).toEqual({});
    expect(captured.backdrop.isOpen).toBe(true);

    const onOpenChange = captured.backdrop.onOpenChange as (nextOpen: boolean) => void;
    onOpenChange(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
