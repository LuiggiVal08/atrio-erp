import { Moon, Sun } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';

import { BrandLockup } from '@/shared/ui/BrandLockup';

type Locale = 'es' | 'en';
type ThemeMode = 'light' | 'dark' | 'system';

const NAV_LINKS: Array<{ key: string; href: string; es: string; en: string }> = [
  { key: 'producto', href: '#modules', es: 'Producto', en: 'Product' },
  { key: 'industrias', href: '#industries', es: 'Industrias', en: 'Industries' },
  { key: 'modulos', href: '#modules', es: 'Módulos', en: 'Modules' },
  { key: 'precios', href: '#modules', es: 'Precios', en: 'Pricing' },
  { key: 'preguntas', href: '#faq', es: 'Preguntas', en: 'FAQ' },
];

export function Header({
  locale,
  setLocale,
  mode,
  setMode,
  onNav,
}: {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  onNav: (href: string) => void;
}) {
  const es = locale === 'en' ? false : true;
  const headerRef = useRef<HTMLDivElement>(null);

  const handleLocaleChange = useCallback(() => {
    setLocale(locale === 'es' ? 'en' : 'es');
  }, [locale, setLocale]);

  const handleModeChange = useCallback(() => {
    if (mode === 'light') {
      setMode('dark');
    } else if (mode === 'dark') {
      setMode('system');
    } else {
      setMode('light');
    }
  }, [mode, setMode]);

  const isDark =
    mode === 'dark' ||
    (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <header ref={headerRef} className="fixed inset-x-0 top-0 z-50 px-6 md:px-10 pt-4">
      <div className="mx-auto max-w-[1280px]">
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-canvas/80 backdrop-blur-md border border-white/10 shadow-xl px-5 py-3">
          {/* Left: Brand */}
          <BrandLockup showErp={true} className="shrink-0" />

          {/* Center: Navigation (desktop only) */}
          <nav
            className="hidden md:flex items-center gap-6 text-[14px] font-medium"
            aria-label="Navegación principal"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.key}
                href={link.href}
                onClick={(event) => {
                  event.preventDefault();
                  onNav(link.href);
                }}
                className="transition-colors duration-150 hover:text-accent text-text-secondary"
              >
                {es ? link.es : link.en}
              </a>
            ))}
          </nav>

          {/* Right: Actions */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Theme toggle */}
            <button
              type="button"
              onClick={handleModeChange}
              aria-label={
                isDark
                  ? es
                    ? 'Cambiar a modo claro'
                    : 'Switch to light mode'
                  : es
                    ? 'Cambiar a modo oscuro'
                    : 'Switch to dark mode'
              }
              className="min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-surface hover:bg-surface-hover transition-colors inline-flex"
            >
              {isDark ? (
                <Sun className="w-5 h-5 text-text-primary" aria-hidden="true" />
              ) : (
                <Moon className="w-5 h-5 text-text-primary" aria-hidden="true" />
              )}
            </button>

            {/* Sign in link */}
            <Link
              to="/login"
              className="hidden min-h-[40px] items-center px-3 text-[14px] font-medium text-text-secondary hover:text-text-primary transition-colors md:inline-flex"
            >
              {es ? 'Iniciar sesión' : 'Sign in'}
            </Link>

            {/* Language selector */}
            <button
              type="button"
              onClick={handleLocaleChange}
              aria-label={locale === 'es' ? 'Switch to English' : 'Cambiar a español'}
              className="min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-surface hover:bg-surface-hover px-3 text-[13px] font-medium text-text-secondary transition-colors"
            >
              {locale.toUpperCase()}
            </button>

            {/* CTA demo - using theme accent color */}
            <a
              href="#contact"
              onClick={(event) => {
                event.preventDefault();
                onNav('#contact');
              }}
              className="hidden min-h-[40px] items-center justify-center px-5 text-[14px] font-medium rounded-full bg-accent text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-[0.98] md:inline-flex"
            >
              {es ? 'Solicitar demo' : 'Request demo'}
            </a>

            {/* Mobile fallback: theme + language + demo */}
            <div className="md:hidden flex items-center gap-2">
              <button
                type="button"
                onClick={handleModeChange}
                aria-label={
                  isDark
                    ? es
                      ? 'Cambiar a modo claro'
                      : 'Switch to light mode'
                    : es
                      ? 'Cambiar a modo oscuro'
                      : 'Switch to dark mode'
                }
                className="min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-surface hover:bg-surface-hover"
              >
                {isDark ? (
                  <Sun className="w-5 h-5 text-text-primary" aria-hidden="true" />
                ) : (
                  <Moon className="w-5 h-5 text-text-primary" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={handleLocaleChange}
                aria-label={locale === 'es' ? 'Switch to English' : 'Cambiar a español'}
                className="min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-surface hover:bg-surface-hover px-3 text-[13px] font-medium text-text-secondary"
              >
                {locale.toUpperCase()}
              </button>
              <a
                href="#contact"
                onClick={(event) => {
                  event.preventDefault();
                  onNav('#contact');
                }}
                className="min-h-[40px] px-4 items-center justify-center rounded-full bg-accent text-on-accent text-[14px] font-medium transition-colors hover:bg-accent-hover active:scale-[0.98] inline-flex"
              >
                {es ? 'Demo' : 'Demo'}
              </a>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
