import { sileo } from 'sileo';

interface ToastConfig {
  title: string;
  description?: string;
  duration?: number | null;
  styles?: Record<string, string>;
}

interface ToastResult {
  title: string;
  description?: string;
}

export interface ConfirmToastConfig {
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
}

export const toastService = {
  confirm: ({ title, description, confirmLabel = 'Confirmar', onConfirm }: ConfirmToastConfig): string => {
    let id = '';
    const cleanup = () => document.removeEventListener('keydown', handleKeyDown);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      sileo.dismiss(id);
      cleanup();
    };

    id = sileo.show({
      type: 'warning',
      title,
      description,
      duration: null,
      button: {
        title: confirmLabel,
        onClick: async () => {
          sileo.dismiss(id);
          cleanup();
          try {
            await onConfirm();
          } catch (error) {
            sileo.error({
              title: 'No se pudo completar la acción',
              description: error instanceof Error ? error.message : 'Inténtalo nuevamente.',
            });
          }
        },
      },
    });
    document.addEventListener('keydown', handleKeyDown);
    return id;
  },

  success: (title: string, description?: string) => {
    sileo.success({ title, description });
  },

  error: (title: string, description?: string) => {
    sileo.error({ title, description });
  },

  loading: (title: string, description?: string) => {
    sileo.show({ title, description, type: 'loading' });
  },

  promise: <T>(
    promise: Promise<T>,
    config: {
      loading: ToastConfig;
      success: (result: T) => ToastResult;
      error: (err: unknown) => ToastResult;
    },
  ): Promise<T> => {
    return sileo.promise(
      () => promise,
      {
        loading: { title: config.loading.title, description: config.loading.description },
        success: (data: T) => {
          const res = config.success(data);
          return { title: res.title, description: res.description };
        },
        error: (err: unknown) => {
          const res = config.error(err);
          return { title: res.title, description: res.description };
        },
      },
    );
  },
};
