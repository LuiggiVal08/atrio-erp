import { useTranslation } from '@/shared/hooks/useTranslation';

export function MapHeader() {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
        {t('commercialMap.header.title')}
      </h1>
      <p className="text-sm text-text-secondary">{t('commercialMap.header.subtitle')}</p>
    </div>
  );
}
