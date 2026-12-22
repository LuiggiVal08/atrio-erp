import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { BrandLockup } from '@/shared/ui/BrandLockup';

type Locale = 'es' | 'en';
type LegalKind = 'terms' | 'privacy';

const COOKIE_CONSENT_KEY = 'atrio-cookie-consent';

function ConsentSwitch({
  checked,
  disabled = false,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-end ${
        disabled ? 'cursor-not-allowed opacity-70' : ''
      }`}
    >
      <span
        className={`flex h-6 w-11 items-center p-[3px] ${
          checked ? 'bg-accent' : 'bg-border-light'
        }`}
      >
        <span
          className={`size-[18px] bg-canvas transition-transform duration-150 ${
            checked ? 'translate-x-5' : ''
          }`}
        />
      </span>
    </button>
  );
}

export function CookieBanner({
  locale,
  onLegal,
  onDismiss,
}: {
  locale: Locale;
  onLegal: (kind: LegalKind) => void;
  onDismiss: () => void;
}) {
  const es = locale === 'es';
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  const save = (values: { analytics: boolean; marketing: boolean }) => {
    try {
      window.localStorage.setItem(
        COOKIE_CONSENT_KEY,
        JSON.stringify({ essential: true, ...values, savedAt: new Date().toISOString() }),
      );
    } catch {}
    onDismiss();
  };

  const legalClass =
    'inline-flex min-h-[44px] items-center text-[14px] text-text-secondary transition-colors hover:text-accent';
  const actionClass =
    'inline-flex min-h-[44px] items-center bg-surface px-3 text-[14px] text-text-primary transition-colors hover:text-accent';

  return (
    <aside
      aria-label={es ? 'Preferencias de cookies' : 'Cookie preferences'}
      className="fixed inset-x-0 top-[81px] z-[70] max-h-[140px] overflow-y-auto bg-canvas/95"
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-6 py-2 md:flex-row md:items-center md:justify-between md:gap-6 md:px-10">
        <div className="flex items-center gap-6">
          <p className="font-brand text-[16px] font-bold text-text-primary">
            {es ? 'Preferencias de cookies' : 'Cookie preferences'}
          </p>
          <div className="hidden flex-wrap gap-x-4 md:flex">
            <button type="button" onClick={() => onLegal('terms')} className={legalClass}>
              {es ? 'Términos y condiciones' : 'Terms and conditions'}
            </button>
            <button type="button" onClick={() => onLegal('privacy')} className={legalClass}>
              {es ? 'Política de privacidad' : 'Privacy policy'}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2 md:min-w-[600px] md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">
                {es ? 'Esenciales' : 'Essential'}
              </span>
              <ConsentSwitch
                checked
                disabled
                label={es ? 'Cookies esenciales siempre activas' : 'Essential cookies always on'}
                onChange={() => undefined}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">{es ? 'Analíticas' : 'Analytics'}</span>
              <ConsentSwitch
                checked={analytics}
                label={es ? 'Cookies analíticas' : 'Analytics cookies'}
                onChange={setAnalytics}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-text-primary">
                {es ? 'Marketing' : 'Marketing'}
              </span>
              <ConsentSwitch
                checked={marketing}
                label={es ? 'Cookies de marketing' : 'Marketing cookies'}
                onChange={setMarketing}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => save({ analytics: true, marketing: true })}
              className="inline-flex min-h-[44px] items-center bg-accent px-3 text-[14px] font-medium text-on-accent transition-colors hover:bg-accent-hover"
            >
              <span className="md:hidden">{es ? 'Aceptar' : 'Accept'}</span>
              <span className="hidden md:inline">{es ? 'Aceptar todo' : 'Accept all'}</span>
            </button>
            <button
              type="button"
              onClick={() => save({ analytics: false, marketing: false })}
              className={actionClass}
            >
              <span className="md:hidden">{es ? 'Rechazar' : 'Reject'}</span>
              <span className="hidden md:inline">
                {es ? 'Rechazar opcionales' : 'Reject optional'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => save({ analytics, marketing })}
              className={actionClass}
            >
              <span className="md:hidden">{es ? 'Guardar' : 'Save'}</span>
              <span className="hidden md:inline">
                {es ? 'Guardar selección' : 'Save selection'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function LegalDialog({
  kind,
  locale,
  onClose,
}: {
  kind: LegalKind;
  locale: Locale;
  onClose: () => void;
}) {
  const es = locale === 'es';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const content =
    kind === 'terms'
      ? {
          title: es ? 'Términos y condiciones' : 'Terms and conditions',
          body: es
            ? 'Esta página presenta información general de Atrio ERP. El acceso y uso del servicio se rige por los términos acordados con Odalx al momento de la contratación. Para información completa, escribe a support@atrioerp.com.'
            : 'This page presents general information about Atrio ERP. Access to and use of the service are governed by the terms agreed with Odalx at the time of contracting. For complete information, write to support@atrioerp.com.',
        }
      : {
          title: es ? 'Política de privacidad' : 'Privacy policy',
          body: es
            ? 'Esta página no activa analítica o marketing sin tu consentimiento. Las cookies esenciales conservan únicamente tus preferencias de idioma, tema y privacidad en este navegador. Para la política completa, escribe a support@atrioerp.com.'
            : 'This page does not enable analytics or marketing without your consent. Essential cookies only keep your language, theme, and privacy preferences in this browser. For the full policy, write to support@atrioerp.com.',
        };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-4 md:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-dialog-title"
        className="w-full max-w-[640px] bg-surface p-6 md:p-8"
      >
        <div className="flex items-start justify-between gap-6">
          <h2 id="legal-dialog-title" className="font-brand text-[28px] font-bold leading-tight text-text-primary">
            {content.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={es ? 'Cerrar' : 'Close'}
            autoFocus
            className="inline-flex size-[44px] shrink-0 items-center justify-center text-text-secondary transition-colors hover:text-accent"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-6 text-[16px] leading-relaxed text-text-secondary">{content.body}</p>
      </div>
    </div>
  );
}

export default function Footer({
  locale,
  onNav,
  onLegal,
}: {
  locale: Locale;
  onNav: (href: string) => void;
  onLegal: (kind: LegalKind) => void;
}) {
  const es = locale === 'es';
  const linkClass =
    'inline-flex min-h-[44px] items-center text-[16px] text-text-secondary transition-colors duration-150 hover:text-accent';
  const explore = [
    { href: '#modules', es: 'Capacidades', en: 'Capabilities' },
    { href: '#workflow', es: 'Flujo', en: 'Workflow' },
    { href: '#industries', es: 'Industrias', en: 'Industries' },
    { href: '#faq', es: 'Preguntas', en: 'FAQ' },
  ];

  return (
    <footer className="bg-surface px-6 pb-10 pt-[12svh] md:px-10">
      <div className="grid gap-12 md:grid-cols-12 md:gap-6">
        <div className="md:col-span-5">
          <BrandLockup />
          <p className="mt-6 max-w-[36ch] text-[16px] leading-normal text-text-secondary">
            {es
              ? 'ERP para mostrador: caja, inventario, productos y servicios en una sola operación.'
              : 'Counter ERP: till, inventory, products, and services in one operation.'}
          </p>
        </div>
        <nav aria-label={es ? 'Explorar' : 'Explore'} className="md:col-span-3 md:col-start-7">
          <p className="font-brand text-[16px] font-bold text-text-primary">
            {es ? 'Explorar' : 'Explore'}
          </p>
          <ul className="mt-5 space-y-1">
            {explore.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={(event) => {
                    event.preventDefault();
                    onNav(link.href);
                  }}
                  className={linkClass}
                >
                  {es ? link.es : link.en}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={es ? 'Acceso' : 'Access'} className="md:col-span-3 md:col-start-10">
          <p className="font-brand text-[16px] font-bold text-text-primary">
            {es ? 'Acceso' : 'Access'}
          </p>
          <ul className="mt-5 space-y-1">
            <li>
              <a
                href="#contacto"
                onClick={(event) => {
                  event.preventDefault();
                  onNav('#contacto');
                }}
                className={linkClass}
              >
                {es ? 'Contacto' : 'Contact'}
              </a>
            </li>
            <li>
              <Link to="/login" className={linkClass}>
                {es ? 'Iniciar sesión' : 'Sign in'}
              </Link>
            </li>
            <li>
              <a href="mailto:support@atrioerp.com" className={linkClass}>
                {es ? 'Soporte' : 'Support'}
              </a>
            </li>
          </ul>
        </nav>
      </div>
      <div className="mt-16 bg-border-light p-px">
        <div className="bg-surface" />
      </div>
      <div className="mt-6 flex flex-col gap-3 text-[14px] text-text-secondary md:flex-row md:items-center md:justify-between">
        <span>© {new Date().getFullYear()} Odalx</span>
        <div className="flex flex-wrap gap-x-6">
          <button
            type="button"
            onClick={() => onLegal('terms')}
            className="inline-flex min-h-[44px] items-center transition-colors hover:text-accent"
          >
            {es ? 'Términos y condiciones' : 'Terms and conditions'}
          </button>
          <button
            type="button"
            onClick={() => onLegal('privacy')}
            className="inline-flex min-h-[44px] items-center transition-colors hover:text-accent"
          >
            {es ? 'Política de privacidad' : 'Privacy policy'}
          </button>
        </div>
        <span>{es ? 'Atrio ERP para mostrador' : 'Atrio ERP for the counter'}</span>
      </div>
    </footer>
  );
}
