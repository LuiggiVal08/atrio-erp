import { beforeEach, describe, expect, it, vi } from 'vitest';

const sileo = vi.hoisted(() => ({
  show: vi.fn(),
  dismiss: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  promise: vi.fn(),
}));

vi.mock('sileo', () => ({ sileo }));

import { toastService } from '@/core/services/toast-service';

describe('toastService.confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sileo.show.mockReturnValue('toast-1');
  });

  it('does not run onConfirm merely by opening or cancelling the confirmation', () => {
    const onConfirm = vi.fn();
    const id = toastService.confirm({ title: '¿Descartar pendientes incompletos?', onConfirm });

    expect(onConfirm).not.toHaveBeenCalled();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(sileo.dismiss).toHaveBeenCalledWith(id);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(sileo.error).not.toHaveBeenCalled();
  });

  it('shows a persistent Sileo warning with a confirmation action', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    let button!: { title: string; onClick: () => Promise<void> };

    sileo.show.mockImplementation((options: { button: typeof button }) => {
      button = options.button;
      return 'toast-1';
    });

    toastService.confirm({
      title: '¿Descartar pendientes incompletos?',
      description: 'Solo se eliminarán registros no reproducibles.',
      confirmLabel: 'Descartar',
      onConfirm,
    });

    expect(sileo.show).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'warning',
        title: '¿Descartar pendientes incompletos?',
        duration: null,
      }),
    );
    expect(button.title).toBe('Descartar');

    await button.onClick();

    expect(sileo.dismiss).toHaveBeenCalledWith('toast-1');
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(sileo.error).not.toHaveBeenCalled();
  });

  it('reports action failure through Sileo', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('No se pudo borrar'));
    let button!: { title: string; onClick: () => Promise<void> };
    sileo.show.mockImplementation((options: { button: typeof button }) => {
      button = options.button;
      return 'toast-1';
    });

    toastService.confirm({ title: 'Confirmar', onConfirm });
    await button.onClick();

    expect(sileo.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'No se pudo completar la acción',
        description: 'No se pudo borrar',
      }),
    );
  });
});
