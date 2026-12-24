import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useDemoModalStore } from '@/landing/store/demo-modal-store';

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
              <span className="text-[14px] text-text-primary">
                {es ? 'Analíticas' : 'Analytics'}
              </span>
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
          <h2
            id="legal-dialog-title"
            className="font-brand text-[28px] font-bold leading-tight text-text-primary"
          >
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

export default function Footer({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const openDemo = useDemoModalStore((state) => state.openDemo);

  return (
    <footer className="pt-16 pb-10 px-4 sm:px-6 lg:px-8  bg-stonewash-100/50 dark:bg-obsidian-950">
      <div className="max-w-7xl mx-auto">
        {/* Top CTA Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
          <h2 className="max-w-xl text-2xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es
              ? 'No vuelvas a decir "no hay sistema" ni "se agotó" jamás.'
              : 'Never say "no system" or "sold out" ever again.'}
          </h2>
          <button
            type="button"
            className="shrink-0 px-5 py-2.5 rounded-xl text-sm font-semibold bg-emerald-400 text-[#06130e] hover:bg-emerald-300 dark:hover:bg-emerald-300 shadow-lg shadow-emeraldbrand-500/20 transition-colors cursor-pointer"
            onClick={openDemo}
          >
            {es ? 'Solicitar demo' : 'Request demo'}
          </button>
        </div>

        {/* Oversized Branding Banner + Barcode Strip */}
        <div className="rounded-3xl overflow-hidden border border-gray-300/90 dark:border-white/[0.12] bg-gradient-to-r from-emerald-50 via-stonewash-50 to-emerald-50 dark:from-[#132a24] dark:via-[#0b1512]/90 dark:to-[#132a24] pt-8 sm:pt-12 pb-4">
          <div className="px-6 text-center select-none">
            <div className="text-[15vw] font-black tracking-[-0.04em] leading-[0.84] text-gray-900 dark:text-emerald-200/95">
              ATRIO
            </div>
          </div>
          {/* Barcode Strip */}
          <div className="mt-6 relative h-14 sm:h-16 w-full flex items-center justify-center overflow-hidden text-gray-900 dark:text-emerald-400/85">
            <div className="barcode-strip absolute inset-0 opacity-90" />
            <span className="relative z-10 px-4 py-1.5 rounded bg-emerald-50/40 dark:bg-[#091210]/85 text-[10px] sm:text-xs font-mono font-bold tracking-[0.2em] text-gray-900 dark:text-emerald-100/75 border border-emerald-200 dark:border-emerald-400/20">
              ATRIO ERP • FISCAL & STOCK SYSTEM
            </span>
          </div>
        </div>

        {/* 4-Column Footer Links */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 py-12 text-sm">
          <div>
            <h4 className="font-bold text-gray-900 dark:text-white mb-3">
              {es ? 'Producto' : 'Product'}
            </h4>
            <ul className="space-y-2 text-gray-600 dark:text-slate-400">
              <li>
                <a
                  href="#dashboard"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Caja rápida' : 'Fast cash'}
                </a>
              </li>
              <li>
                <a
                  href="#dashboard"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Inventario' : 'Inventory'}
                </a>
              </li>
              <li>
                <a
                  href="#modulos"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Facturación' : 'Invoicing'}
                </a>
              </li>
              <li>
                <a
                  href="#precios"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Precios' : 'Pricing'}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-gray-900 dark:text-white mb-3">
              {es ? 'Módulos' : 'Modules'}
            </h4>
            <ul className="space-y-2 text-gray-600 dark:text-slate-400">
              <li>
                <a
                  href="#modulos"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Multimoneda' : 'Multi-currency'}
                </a>
              </li>
              <li>
                <a
                  href="#modulos"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Tasa BCV' : 'BCV Rate'}
                </a>
              </li>
              <li>
                <a
                  href="#modulos"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Multi-tenant' : 'Multi-tenant'}
                </a>
              </li>
              <li>
                <a
                  href="#modulos"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Reportes' : 'Reports'}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-gray-900 dark:text-white mb-3">
              {es ? 'Soporte' : 'Support'}
            </h4>
            <ul className="space-y-2 text-gray-600 dark:text-slate-400">
              <li>
                <a
                  href="#faq"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Preguntas frecuentes' : 'FAQ'}
                </a>
              </li>
              <li>
                <button
                  type="button"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Solicitar demo' : 'Request demo'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Centro de ayuda' : 'Help center'}
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-gray-900 dark:text-white mb-3">
              {es ? 'Legal' : 'Legal'}
            </h4>
            <ul className="space-y-2 text-gray-600 dark:text-slate-400">
              <li>
                <button
                  type="button"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Términos de servicio' : 'Terms of service'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Política de privacidad' : 'Privacy policy'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="hover:text-emeraldbrand-600 dark:hover:text-emeraldbrand-400 transition-colors"
                >
                  {es ? 'Seguridad de datos' : 'Data security'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-gray-200/80 dark:border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500 dark:text-slate-500">
          <p>© 2026 Atrio ERP. Todos los derechos reservados.</p>
          <p>
            {es
              ? 'Hecho para comercios en Venezuela y Colombia.'
              : 'Made for businesses in Venezuela and Colombia.'}
          </p>
        </div>
      </div>
    </footer>
  );
}
