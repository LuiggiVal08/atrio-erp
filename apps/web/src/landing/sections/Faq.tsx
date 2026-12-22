import type { Locale } from './types';
import { useState } from 'react';

const faqs = [
  {
    qEs: '¿Cómo funciona el mostrador?',
    qEn: 'How does the counter work?',
    aEs: 'Desde una sola pantalla buscas productos por nombre o código, eliges la moneda de pago (USD, Bs. o mixto), Atrio descuenta el inventario en tiempo real y genera el comprobante al instante.',
    aEn: 'From a single screen you search products by name or code, choose the payment currency (USD, Bs. or mixed), Atrio reduces inventory in real time and generates the receipt instantly.',
  },
  {
    qEs: '¿Tiene soporte técnico?',
    qEn: 'Do you have technical support?',
    aEs: 'Sí. Ofrecemos soporte por WhatsApp y correo en horario comercial para los planes Básico y Profesional, y soporte prioritario 24/7 en el plan Enterprise.',
    aEn: 'Yes. We offer WhatsApp and email support during business hours for Basic and Professional plans, and priority 24/7 support on the Enterprise plan.',
  },
  {
    qEs: '¿Se puede usar fuera de línea?',
    qEn: 'Can it be used offline?',
    aEs: 'Puedes seguir registrando ventas en cola local si hay una interrupción breve de internet. En cuanto vuelve la conexión, los movimientos y el stock se sincronizan automáticamente.',
    aEn: 'You can keep registering sales in local queue if there is a brief internet interruption. As soon as the connection returns, movements and stock sync automatically.',
  },
  {
    qEs: '¿Qué incluye la versión básica?',
    qEn: 'What does the basic version include?',
    aEs: 'Incluye 1 tienda, 1 caja activa, catálogo de productos con control de stock esencial y el reporte diario de ventas sin costo mensual.',
    aEn: 'Includes 1 store, 1 active till, product catalog with essential stock control and the daily sales report with no monthly cost.',
  },
  {
    qEs: '¿Cómo funciona la tasa BCV?',
    qEn: 'How does the BCV rate work?',
    aEs: 'Atrio consulta la tasa oficial del BCV y actualiza automáticamente los precios mostrados en bolívares, manteniendo tus costos y márgenes protegidos en dólares.',
    aEn: 'Atrio queries the official BCV rate and automatically updates the prices shown in bolívares, keeping your costs and margins protected in dollars.',
  },
] as const;

export function Faq({ locale }: { locale: Locale }) {
  const es = locale === 'es';
  const [openIndex, setOpenIndex] = useState<number>(0);

  return (
    <section id="faq" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 border-t border-gray-200/70 dark:border-white/[0.06]">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            {es ? 'Preguntas en el mostrador' : 'Questions at the counter'}
          </h2>
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">
            {es
              ? 'Respuestas directas sobre cómo implementamos Atrio ERP en tu comercio.'
              : 'Direct answers about how we implement Atrio ERP in your business.'}
          </p>
        </div>

        <div className="lg:col-span-8 divide-y divide-gray-200 dark:divide-white/[0.08] border-y border-gray-200 dark:border-white/[0.08]">
          {faqs.map((faq, index) => {
            const open = openIndex === index;
            return (
              <div key={index} className="faq-item" data-index={index}>
                <button
                  type="button"
                  className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer transition-colors"
                  onClick={() => setOpenIndex(open ? -1 : index)}
                >
                  <span className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white">
                    {es ? faq.qEs : faq.qEn}
                  </span>
                  <svg
                    className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0 transition-transform duration-280"
                    style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <div
                  className="overflow-hidden"
                  style={{
                    display: 'grid',
                    gridTemplateRows: open ? '1fr' : '0fr',
                    transition: 'grid-template-rows 0.32s ease',
                  }}
                >
                  <div className="pb-5 text-sm text-gray-600 dark:text-slate-400 leading-relaxed">
                    {es ? faq.aEs : faq.aEn}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

