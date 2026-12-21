import { Modal as HeroModal, useOverlayState } from '@heroui/react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { useTranslation } from '@/shared/hooks/useTranslation';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  dismissible?: boolean;
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
} as const;

export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  dismissible = true,
}: ModalProps) {
  const { t } = useTranslation();
  const state = useOverlayState({
    isOpen: open,
    onOpenChange: (isOpen) => {
      if (!isOpen) onClose();
    },
  });

  if (!open) return null;

  return (
    <HeroModal.Backdrop
      isOpen={state.isOpen}
      onOpenChange={state.setOpen}
      isDismissable={dismissible}
      isKeyboardDismissDisabled={!dismissible}
      className="bg-black/60 backdrop-blur-sm"
    >
      <HeroModal.Container size="lg" className="p-4 sm:p-6">
        <HeroModal.Dialog
          aria-label={title}
          className={`border border-border bg-overlay text-text-primary shadow-2xl ${sizeClasses[size]}`}
        >
          <HeroModal.Header className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border pb-4">
            <HeroModal.Heading className="font-brand text-base font-extrabold text-text-primary">
              {title}
            </HeroModal.Heading>
            <HeroModal.CloseTrigger
              aria-label={t('common.close')}
              isDisabled={!dismissible}
              className="static rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            >
              <X size={18} aria-hidden="true" />
            </HeroModal.CloseTrigger>
          </HeroModal.Header>
          <HeroModal.Body className="pt-4 text-sm text-text-secondary">{children}</HeroModal.Body>
        </HeroModal.Dialog>
      </HeroModal.Container>
    </HeroModal.Backdrop>
  );
}
