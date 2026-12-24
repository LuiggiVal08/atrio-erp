import { useCallback } from 'react';

import { useAuthStore } from '@/core/auth/store';
import { t } from '@/i18n/i18n';

export function useTranslation() {
  const locale = useAuthStore((s) => s.user?.locale ?? 'es');
  const translate = useCallback(
    (key: string, params?: Record<string, string | number>) => t(key, locale, params),
    [locale],
  );

  return {
    t: translate,
    locale,
  };
}
