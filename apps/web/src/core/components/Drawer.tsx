import { Drawer as HeroDrawer, useOverlayState } from '@heroui/react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { useTranslation } from '@/shared/hooks/useTranslation';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
}

export function Drawer({ open, onClose, title, children, footer, icon }: DrawerProps) {
  const { t } = useTranslation();
  const state = useOverlayState({
    isOpen: open,
    onOpenChange: (isOpen) => {
      if (!isOpen) onClose();
    },
  });

  return (
    <HeroDrawer.Root isOpen={state.isOpen} onOpenChange={state.setOpen}>
      <HeroDrawer.Backdrop className="bg-black/60 backdrop-blur-sm">
        <HeroDrawer.Content placement="right">
          <HeroDrawer.Dialog
            aria-label={title}
            className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[560px]"
          >
            <HeroDrawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
              <HeroDrawer.Heading className="flex min-w-0 flex-1 items-center justify-start gap-2 text-left font-brand text-base font-extrabold text-text-primary">
                {icon && (
                  <span
                    className="inline-flex shrink-0 items-center text-accent"
                    aria-hidden="true"
                  >
                    {icon}
                  </span>
                )}
                {title}
              </HeroDrawer.Heading>
              <HeroDrawer.CloseTrigger
                aria-label={t('common.close')}
                className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              >
                <X size={18} aria-hidden="true" />
              </HeroDrawer.CloseTrigger>
            </HeroDrawer.Header>
            <HeroDrawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-4 text-sm text-text-secondary">
              {children}
            </HeroDrawer.Body>
            {footer && (
              <HeroDrawer.Footer className="shrink-0 border-t border-border px-6 py-4">
                {footer}
              </HeroDrawer.Footer>
            )}
          </HeroDrawer.Dialog>
        </HeroDrawer.Content>
      </HeroDrawer.Backdrop>
    </HeroDrawer.Root>
  );
}
