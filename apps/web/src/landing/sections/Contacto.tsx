import { Send } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import type { Locale } from './types';

function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={{
        transitionDelay: `${delay}ms`,
        transitionDuration: `${Math.min(600 + delay, 900)}ms`,
      }}
    >
      {children}
    </div>
  );
}

export function Contacto({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const [form, setForm] = useState({ name: '', email: '', company: '', message: '' });
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const sentTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingRef = useRef(false);
  const supportHint = es ? 'o escribe a support@atrioerp.com.' : 'or email support@atrioerp.com.';

  useEffect(
    () => () => {
      if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
    },
    [],
  );

  const updateField = useCallback((field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError('');
    setSent(false);
  }, []);

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (submittingRef.current) return;
      submittingRef.current = true;
      setError('');
      setSent(false);
      setSubmitting(true);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch('/api/v1/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
          signal: controller.signal,
        });
        if (response.ok) {
          if (sentTimeoutRef.current) clearTimeout(sentTimeoutRef.current);
          setSent(true);
          setForm({ name: '', email: '', company: '', message: '' });
          sentTimeoutRef.current = setTimeout(() => setSent(false), 4000);
        } else if (response.status === 400) {
          setError(
            es
              ? `No pudimos entender los datos. Revisa el mensaje e inténtalo de nuevo ${supportHint}`
              : `We could not read the details. Check the message and try again ${supportHint}`,
          );
        } else if (response.status === 429) {
          setError(
            es
              ? `Recibimos muchas solicitudes. Espera un momento e inténtalo de nuevo ${supportHint}`
              : `We are receiving many requests. Wait a moment and try again ${supportHint}`,
          );
        } else {
          setError(
            es
              ? `No pudimos enviar tu mensaje. Inténtalo de nuevo ${supportHint}`
              : `We could not send your message. Try again ${supportHint}`,
          );
        }
      } catch (caught) {
        setError(
          caught instanceof DOMException && caught.name === 'AbortError'
            ? es
              ? `La solicitud tardó demasiado. Inténtalo de nuevo ${supportHint}`
              : `The request timed out. Try again ${supportHint}`
            : es
              ? `No pudimos conectar con el servidor. Revisa tu conexión ${supportHint}`
              : `We could not connect to the server. Check your connection ${supportHint}`,
        );
      } finally {
        clearTimeout(timeout);
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [form, es, supportHint],
  );

  const inputClass =
    'h-[52px] w-full bg-canvas px-4 text-[16px] text-text-primary outline-none transition-colors duration-150 placeholder:text-text-muted focus-visible:ring-2 focus-visible:ring-focus';

  return (
    <section id="contacto" className="bg-canvas px-6 pb-[14svh] pt-[10svh] md:px-10">
      <Reveal>
        <div className="relative mx-auto max-w-[1040px] bg-surface px-6 py-12 md:px-10 md:py-14">
          <span
            aria-hidden="true"
            className="absolute left-[46%] top-0 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-canvas md:block"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-[46%] hidden h-7 w-7 -translate-x-1/2 translate-y-1/2 rounded-full bg-canvas md:block"
          />
          <span
            aria-hidden="true"
            className="absolute left-[46%] top-7 hidden h-[calc(100%-3.5rem)] w-0 border-l-[3px] border-dotted border-canvas md:block"
          />
          <div className="grid gap-10 md:grid-cols-2 md:gap-12">
            <div className="flex flex-col justify-between">
              <h2 className="max-w-[14ch] font-brand text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary md:max-w-none md:text-[32px]">
                {es ? 'Hablemos de tu operación' : 'Tell us about your operation'}
              </h2>
              <p className="text-[16px] leading-normal text-text-primary">
                {es
                  ? 'Cuéntanos qué vendes, si compras insumos, elaboras o prestas servicios. También puedes escribirnos a '
                  : 'Tell us what you sell, whether you buy inputs, make products, or provide services. You can also email '}
                <a
                  href="mailto:support@atrioerp.com"
                  className="underline underline-offset-4 transition-colors duration-150 hover:text-accent"
                >
                  support@atrioerp.com
                </a>
                .
              </p>
              <p className="mt-4 text-[14px] leading-normal text-text-secondary">
                {es
                  ? 'El modelo comercial está en definición. Usaremos tu mensaje para entender tu caso y responderte con el siguiente paso adecuado.'
                  : 'The commercial model is being defined. We will use your message to understand your case and respond with the right next step.'}
              </p>
              <span
                aria-hidden="true"
                className="send-illustration mt-4 block h-[160px] w-[240px] text-text-secondary"
              >
                <svg
                  className="block h-full w-full mx-auto"
                  viewBox="0 0 240 160"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect width="240" height="160" rx="12" fill="currentColor" opacity="0.08" />
                  <path
                    d="M40 40h160v80H40z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    opacity="0.3"
                  />
                  <path
                    d="M40 40L120 80L40 120"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.5"
                  />
                  <circle cx="120" cy="80" r="6" fill="currentColor" opacity="0.6" />
                </svg>
              </span>
            </div>

            <form onSubmit={handleSubmit} aria-busy={submitting} className="space-y-4">
              <div>
                <label
                  htmlFor="contact-name"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Tu nombre' : 'Your name'}
                </label>
                <input
                  id="contact-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className={inputClass}
                  placeholder={es ? 'Ana Pérez' : 'Ana Perez'}
                />
              </div>
              <div>
                <label
                  htmlFor="contact-email"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Correo electrónico' : 'Email'}
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  inputMode="email"
                  value={form.email}
                  onChange={(event) => updateField('email', event.target.value)}
                  className={inputClass}
                  placeholder={es ? 'ana@tienda.com' : 'ana@store.com'}
                />
              </div>
              <div>
                <label
                  htmlFor="contact-company"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Nombre de la empresa' : 'Company name'}
                </label>
                <input
                  id="contact-company"
                  required
                  maxLength={120}
                  autoComplete="organization"
                  value={form.company}
                  onChange={(event) => updateField('company', event.target.value)}
                  className={inputClass}
                  placeholder="Tienda Ana"
                />
              </div>
              <div>
                <label
                  htmlFor="contact-message"
                  className="mb-1 block text-[14px] text-text-secondary"
                >
                  {es ? 'Tu mensaje' : 'Your message'}
                </label>
                <textarea
                  id="contact-message"
                  rows={3}
                  required
                  maxLength={2000}
                  aria-describedby="contact-message-hint"
                  value={form.message}
                  onChange={(event) => updateField('message', event.target.value)}
                  className={`${inputClass} h-auto resize-none py-3`}
                  placeholder={
                    es
                      ? 'Ej.: vendo en mostrador, manejo insumos y quiero controlar caja e inventario.'
                      : 'E.g.: I sell at a counter, manage inputs, and want to control cash and inventory.'
                  }
                />
                <p id="contact-message-hint" className="sr-only">
                  {es ? 'Máximo 2000 caracteres.' : 'Up to 2,000 characters.'}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex h-[56px] w-full items-center justify-center gap-2 bg-accent text-[16px] font-medium text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  es ? (
                    'Enviando…'
                  ) : (
                    'Sending…'
                  )
                ) : sent ? (
                  es ? (
                    'Enviado'
                  ) : (
                    'Sent'
                  )
                ) : (
                  <>
                    {es ? 'Enviar solicitud de demo' : 'Request demo'}
                    <Send size={16} aria-hidden="true" />
                  </>
                )}
              </button>
              {(sent || error) && (
                <p
                  id="contact-status"
                  role={error ? 'alert' : 'status'}
                  aria-live="polite"
                  aria-atomic="true"
                  className="text-[14px] text-text-secondary"
                >
                  {error || (es ? 'Mensaje enviado.' : 'Message sent.')}
                </p>
              )}
            </form>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
