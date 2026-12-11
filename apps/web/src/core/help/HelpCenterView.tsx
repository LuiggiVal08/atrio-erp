import { ArrowRight, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useTranslation } from '@/shared/hooks/useTranslation';

const FAQ_COUNT = 4;

export function HelpCenterView() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const quickLinks = [
    {
      title: t('help.quickLinks.profile.title'),
      description: t('help.quickLinks.profile.description'),
      action: () => navigate('/profile'),
    },
    {
      title: t('help.quickLinks.settings.title'),
      description: t('help.quickLinks.settings.description'),
      action: () => navigate('/settings'),
    },
    {
      title: t('help.quickLinks.pos.title'),
      description: t('help.quickLinks.pos.description'),
      action: () => navigate('/pos'),
    },
  ];

  const shortcuts = [
    { keys: 'F2', label: t('help.shortcuts.search') },
    { keys: 'F4', label: t('help.shortcuts.customer') },
    { keys: 'F8', label: t('help.shortcuts.pay') },
    { keys: '?', label: t('help.shortcuts.help') },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl p-6 lg:p-8">
      <header className="max-w-3xl">
        <p className="text-sm font-medium text-accent">{t('sidebar.help.label')}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
          {t('help.title')}
        </h1>
        <p className="mt-3 text-base leading-7 text-text-secondary">{t('help.subtitle')}</p>
      </header>

      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section
            aria-labelledby="help-quick-links"
            className="rounded-2xl border border-border bg-surface p-5 sm:p-6"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="help-quick-links" className="text-lg font-semibold text-text-primary">
                {t('help.quickLinks.title')}
              </h2>
            </div>
            <div className="mt-4 divide-y divide-border rounded-xl border border-border/70 bg-surface-raised">
              {quickLinks.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.action}
                  className="group flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:px-5"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-text-primary sm:text-base">
                      {item.title}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-text-secondary">
                      {item.description}
                    </span>
                  </span>
                  <ArrowRight
                    size={18}
                    className="shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text-primary"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="help-faq"
            className="rounded-2xl border border-border bg-surface p-5 sm:p-6"
          >
            <h2 id="help-faq" className="text-lg font-semibold text-text-primary">
              {t('help.faq.title')}
            </h2>
            <div className="mt-4 divide-y divide-border rounded-xl border border-border/70 bg-surface-raised">
              {Array.from({ length: FAQ_COUNT }, (_, i) => (
                <details key={i} className="group px-4 py-4 sm:px-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-base [&::-webkit-details-marker]:hidden">
                    <span>{t(`help.faq.items.${i}.q`)}</span>
                    <span
                      aria-hidden="true"
                      className="shrink-0 text-text-muted transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary">
                    {t(`help.faq.items.${i}.a`)}
                  </p>
                </details>
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section
            aria-labelledby="help-shortcuts"
            className="rounded-2xl border border-border bg-surface p-5 sm:p-6"
          >
            <h2 id="help-shortcuts" className="text-lg font-semibold text-text-primary">
              {t('help.shortcuts.title')}
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              {t('help.shortcuts.description')}
            </p>
            <dl className="mt-4 space-y-3">
              {shortcuts.map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between gap-4 rounded-lg border border-border/70 bg-surface-raised px-3 py-2.5"
                >
                  <dt className="text-sm text-text-secondary">{item.label}</dt>
                  <dd>
                    <kbd className="inline-flex min-w-10 items-center justify-center rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text-primary">
                      {item.keys}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section
            aria-labelledby="help-contact"
            className="rounded-2xl border border-border bg-surface p-5 sm:p-6"
          >
            <h2 id="help-contact" className="text-lg font-semibold text-text-primary">
              {t('help.contact.title')}
            </h2>
            <p className="mt-3 text-sm leading-6 text-text-secondary">
              {t('help.contact.description')}
            </p>
            <a
              href={`mailto:${t('help.contact.email')}`}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <Mail size={16} aria-hidden="true" />
              {t('help.contact.action')}
            </a>
            <p className="mt-3 text-center text-xs text-text-muted">{t('help.contact.email')}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
