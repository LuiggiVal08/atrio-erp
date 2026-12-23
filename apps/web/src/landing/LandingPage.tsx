import { X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { useThemeStore } from '@/core/store/theme-store';

import Footer, { CookieBanner, LegalDialog } from './Footer';
import { Header } from './Header';
import {
  Contacto,
  Dashboard,
  Faq,
  Hero,
  Industrias,
  Modulos,
  Precios,
  TresPasos,
} from './sections';
import { useDemoModalStore } from './store/demo-modal-store';

import '@/styles/landing.css';

type Locale = 'es' | 'en';
type LegalKind = 'terms' | 'privacy';

const COOKIE_CONSENT_KEY = 'atrio-cookie-consent';

function hasCookieConsent() {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(COOKIE_CONSENT_KEY) !== null
    );
  } catch {
    return false;
  }
}

function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(() =>
    typeof window !== 'undefined' && localStorage.getItem('atrio-locale') === 'en' ? 'en' : 'es',
  );
  const setLocale = useCallback((next: Locale) => {
    localStorage.setItem('atrio-locale', next);
    setLocaleState(next);
  }, []);
  return { locale, setLocale };
}

const SECTION_TO_NAV_KEY: Record<string, string | null> = {
  dashboard: 'producto',
  'tres-pasos': null,
  industrias: 'industrias',
  modulos: 'modulos',
  precios: 'precios',
  faq: 'preguntas',
  contacto: null,
};

export function LandingPage() {
  const { locale, setLocale } = useLocale();
  const { mode, setMode } = useThemeStore();
  const { open, closeDemo } = useDemoModalStore();
  const es = locale === 'es';
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [cookiesVisible, setCookiesVisible] = useState(() => !hasCookieConsent());
  const [demoSent, setDemoSent] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);

  useEffect(() => {
    if (!legal) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [legal]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'auto';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const scrollToHash = useCallback((hash: string) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector(hash)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      if (window.location.hash) {
        scrollToHash(window.location.hash);
        return;
      }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    };
    syncFromUrl();
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, [scrollToHash]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) {
          const id = visible.target.getAttribute('id');
          if (id) {
            const navKey = SECTION_TO_NAV_KEY[id];
            setActiveSection(navKey ?? null);
          }
        }
      },
      { rootMargin: '-100px 0% -70% 0%', threshold: 0.1 },
    );

    document.querySelectorAll('section[id]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const onNav = useCallback(
    (href: string) => {
      if (window.location.hash !== href) window.history.pushState(null, '', href);
      scrollToHash(href);
    },
    [scrollToHash],
  );

  const handleDemoSubmit = useCallback((event: FormEvent) => {
    event.preventDefault();
    setDemoSent(true);
  }, []);

  useEffect(() => {
    if (!demoSent || !open) return;
    const timer = setTimeout(() => {
      setDemoSent(false);
      closeDemo();
    }, 1500);
    return () => clearTimeout(timer);
  }, [demoSent, open, closeDemo]);

  const closeDemoAndReset = useCallback(() => {
    setDemoSent(false);
    closeDemo();
  }, [closeDemo]);
  const closeLegal = useCallback(() => setLegal(null), []);
  const dismissCookies = useCallback(() => setCookiesVisible(false), []);

  return (
    <div className="min-h-[100svh] bg-stonewash-50 text-gray-900 antialiased dark:bg-obsidian-900 dark:text-slate-50 overflow-x-hidden">
      <style>{`
        html, body { overflow-x: hidden; }
        section[id] { scroll-margin-top: 100px; }
        .reveal { opacity: 0; transform: translateY(18px); transition: opacity 600ms ease, transform 600ms ease; }
        .reveal.is-visible { opacity: 1; transform: none; }
        .step-enter { animation: step-enter 320ms ease both; }
        @keyframes step-enter {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: none; }
        }
        .chart-bar { animation: chart-grow-y 500ms ease both; }
        .chart-bar-x { animation: chart-grow-x 500ms ease both; }
        @keyframes chart-grow-y {
          from { transform: scaleY(0); }
          to { transform: scaleY(1); }
        }
        @keyframes chart-grow-x {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .reveal { opacity: 1; transform: none; transition: none; }
          .step-enter,
          .chart-bar,
          .chart-bar-x { animation: none; transform: none; }
        }
      `}</style>
      <a
        href="#landing-main"
        className="sr-only fixed left-4 top-4 z-[60] inline-flex min-h-[44px] items-center bg-text-primary px-4 text-[14px] font-medium text-canvas focus:not-sr-only"
      >
        {locale === 'es' ? 'Saltar al contenido' : 'Skip to content'}
      </a>
      <Header
        locale={locale}
        setLocale={setLocale}
        mode={mode}
        setMode={setMode}
        onNav={onNav}
        activeSection={activeSection}
        onNavLinkClick={setActiveSection}
      />
      <main id="landing-main">
        <Hero locale={locale} />
        <Dashboard locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <TresPasos locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <Industrias locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <Modulos locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <Precios locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <Faq locale={locale} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <hr className="border-slate-400/60 dark:border-white/10 my-0" />
        </div>
        <Contacto locale={locale} />
      </main>
      <Footer locale={locale} />
      {cookiesVisible && (
        <CookieBanner locale={locale} onLegal={setLegal} onDismiss={dismissCookies} />
      )}
      {legal && <LegalDialog kind={legal} locale={locale} onClose={closeLegal} />}
      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-dialog-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDemoAndReset();
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-gray-200 dark:border-white/10 bg-white dark:bg-obsidian-850 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3
                id="demo-dialog-title"
                className="text-lg font-bold text-gray-900 dark:text-white"
              >
                {es ? 'Solicitar demo de Atrio ERP' : 'Request Atrio ERP demo'}
              </h3>
              <button
                type="button"
                onClick={closeDemoAndReset}
                aria-label={es ? 'Cerrar' : 'Close'}
                className="inline-flex size-[44px] shrink-0 items-center justify-center text-text-secondary transition-colors hover:text-accent"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-5">
              {es
                ? 'Déjanos tus datos y te mostramos el mostrador multimoneda en vivo.'
                : 'Leave your details and we will show you the live multi-currency counter.'}
            </p>
            {!demoSent && (
              <form onSubmit={handleDemoSubmit} className="space-y-3.5">
                <input
                  type="text"
                  required
                  placeholder={es ? 'Nombre de tu comercio' : 'Your business name'}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-obsidian-900 text-gray-900 dark:text-white outline-none focus:border-emerald-500"
                />
                <input
                  type="email"
                  required
                  placeholder={es ? 'correo@tucomercio.com' : 'you@commerce.com'}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-obsidian-900 text-gray-900 dark:text-white outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 text-obsidian-950 hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  {es ? 'Agendar demostración' : 'Schedule demo'}
                </button>
              </form>
            )}
            {demoSent && (
              <p
                id="demo-success-msg"
                className="mt-3 text-xs font-medium text-emerald-600 dark:text-emerald-400 text-center"
              >
                {es
                  ? '¡Solicitud recibida! Te contactaremos muy pronto.'
                  : 'Request received! We will contact you shortly.'}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
