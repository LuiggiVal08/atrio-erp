import { Mail, MessageSquare, Phone, Clock, Send } from 'lucide-react';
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
    'w-full px-3.5 py-2.5 rounded-xl text-sm border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-obsidian-900 text-gray-900 dark:text-white outline-none focus:border-emerald-500 transition-colors';

  return (
    <section id="contacto" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 border-t border-gray-200/70 dark:border-white/[0.06]">
      <div className="max-w-7xl mx-auto">
        <Reveal>
          <div className="rounded-3xl border border-gray-200/90 dark:border-white/[0.09] bg-white dark:bg-obsidian-850 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Left info column (from HTML reference) */}
            <div className="lg:col-span-5 p-8 sm:p-10 bg-stonewash-100/70 dark:bg-obsidian-900/90 border-b lg:border-b-0 lg:border-r border-gray-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-8">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 mb-4">
                  <MessageSquare size={16} aria-hidden="true" />
                  {es ? 'Hablemos de tu negocio' : "Let's talk about your business"}
                </span>
                <h2 className="text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white">
                  {es ? 'Agenda tu demo personalizada' : 'Book your personalized demo'}
                </h2>
                <p className="mt-3 text-sm text-gray-600 dark:text-slate-400 leading-relaxed">
                  {es
                    ? 'Cuéntanos cuántas cajas o sucursales manejas y te mostramos en vivo cómo Atrio ERP conecta tu operación multimoneda.'
                    : 'Tell us how many counters or branches you manage and we will show you live how Atrio ERP connects your multi-currency operation.'}
                </p>
              </div>
              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Mail size={16} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {es ? 'Correo de ventas' : 'Sales email'}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">ventas@atrio-erp.app</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Phone size={16} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {es ? 'WhatsApp / Atención directa' : 'WhatsApp / Direct line'}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {es ? '+58 412 000 0000 • Lun–Sáb' : '+58 412 000 0000 • Mon–Sat'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Clock size={16} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {es ? 'Respuesta rápida' : 'Quick response'}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {es ? 'En menos de 24 horas hábiles' : 'In less than 24 business hours'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: form column — ContactSection form verbatim (untouched logic/classes) */}
            <div className="lg:col-span-7 p-8 sm:p-10">
              <form onSubmit={handleSubmit} aria-busy={submitting} className="space-y-4">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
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
                    className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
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
                    className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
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
                    className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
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
                    className={`${inputClass} resize-none`}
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
                  className="w-full py-3 rounded-xl text-sm font-semibold bg-emerald-500 text-obsidian-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-60"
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
                    className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300 text-center"
                  >
                    {error || (es ? 'Mensaje enviado.' : 'Message sent.')}
                  </p>
                )}
              </form>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
