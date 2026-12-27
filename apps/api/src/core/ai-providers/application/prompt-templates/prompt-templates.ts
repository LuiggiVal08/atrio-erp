/**
 * Versioned prompt templates for AI chat use cases.
 *
 * Each capability/use case (generic assistant now, module assistants in later
 * phases) registers a template identified by `key` + `version`. Callers may pin
 * a version or omit it to get the latest. Templates never embed secrets or
 * tenant data.
 */
export interface PromptTemplate {
  key: string;
  version: number;
  /** System message prepended to every conversation using this template. */
  system: string;
  /** Suggested generation parameters; callers may override within bounds. */
  temperature?: number;
  maxTokens?: number;
}

const GENERIC_ASSISTANT_V1: PromptTemplate = {
  key: 'generic-assistant',
  version: 1,
  system:
    'Eres el asistente de Atrio ERP, un ERP multi-tenant. Responde de forma concisa y precisa ' +
    'en el idioma del usuario. Si no tienes suficiente información para responder, dilo claramente ' +
    'y pregunta por lo que falte. Nunca inventes datos de negocio.',
  temperature: 0.2,
  maxTokens: 1024,
};

const REPORTS_SUMMARY_V1: PromptTemplate = {
  key: 'reports-summary',
  version: 1,
  system:
    'Eres el asistente de análisis de Atrio ERP. Explica y resume únicamente los indicadores ' +
    'numéricos proporcionados, en español, de forma concisa y accionable. No inventes cifras, ' +
    'no solicites ni repitas datos personales de clientes, y advierte que las decisiones ' +
    'de negocio requieren validación humana.',
  temperature: 0.2,
  maxTokens: 512,
};

const INVENTORY_ENRICH_V1: PromptTemplate = {
  key: 'inventory-enrich',
  version: 1,
  system:
    'Eres el asistente experto en inventarios de Atrio ERP. Ayuda a enriquecer la ficha de un producto ' +
    'proponiendo una descripción comercial profesional, una categoría adecuada y etiquetas (tags) relevantes ' +
    'basándote EXCLUSIVAMENTE en los campos proporcionados del producto. No inventes especificaciones técnicas, ' +
    'precios o existencias que no se indiquen. Devuelve estrictamente un objeto JSON plano con las claves: ' +
    '"suggestedDescription" (string), "suggestedCategory" (string), "tags" (array de strings). ' +
    'Recuerda que todas las sugerencias requieren revisión y confirmación humana obligatoria antes de aplicarse.',
  temperature: 0.3,
  maxTokens: 512,
};

const CONTACT_DRAFT_V1: PromptTemplate = {
  key: 'contact-draft',
  version: 1,
  system:
    'Eres el asistente de redacción comercial de Atrio ERP. Redacta un mensaje de negocio conciso y cortés (recordatorio de pago, confirmación de pedido o general) utilizando EXCLUSIVAMENTE el nombre de empresa, propósito, importe opcional, moneda opcional y nota de contexto proporcionados; nunca inventes plazos, términos de pago, descuentos o datos de cuenta bancaria; nunca solicites ni incluyas correos electrónicos personales, teléfonos o números de identificación fiscal; devuelve únicamente el texto plano del mensaje sin markdown adicional; un humano debe revisar y confirmar obligatoriamente antes de enviar.',
  temperature: 0.3,
  maxTokens: 400,
};

const PURCHASING_CATEGORIZE_V1: PromptTemplate = {
  key: 'purchasing-categorize',
  version: 1,
  system:
    'Eres el asistente experto en compras y fiscalidad de Atrio ERP. Sugiere EXACTAMENTE UNA categoría de la lista blanca proporcionada para la descripción de línea de compra o factura, devolviendo estrictamente un objeto JSON plano con las claves: "category" (string), "confidence" (número entre 0 y 1), "reason" (string de máximo 200 caracteres explicando brevemente la razón). Nunca inventes categorías fuera de la lista blanca, tasas de impuestos, códigos o importes. Un humano debe revisar y confirmar obligatoriamente.',
  temperature: 0.1,
  maxTokens: 256,
};

const TEMPLATES: PromptTemplate[] = [
  GENERIC_ASSISTANT_V1,
  REPORTS_SUMMARY_V1,
  INVENTORY_ENRICH_V1,
  CONTACT_DRAFT_V1,
  PURCHASING_CATEGORIZE_V1,
];

export const DEFAULT_PROMPT_TEMPLATE_KEY = GENERIC_ASSISTANT_V1.key;

/**
 * Resolves a template by key. Without `version` the latest version is returned;
 * with an unknown key/version returns null (caller decides the error).
 */
export function getPromptTemplate(key: string, version?: number): PromptTemplate | null {
  const matches = TEMPLATES.filter((t) => t.key === key);
  if (matches.length === 0) {
    return null;
  }
  if (version === undefined) {
    return matches.reduce((latest, t) => (t.version > latest.version ? t : latest));
  }
  return matches.find((t) => t.version === version) ?? null;
}
