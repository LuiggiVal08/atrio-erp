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

const INVENTORY_ENRICH_V1: PromptTemplate = {
  key: 'inventory-enrich',
  version: 1,
  system:
    'Asistente de enriquecimiento de inventario para Atrio ERP. Ayuda a categorizar, validar y completar datos de productos en los inventarios. Responde en el idioma del usuario y devuelve siempre la información en formato JSON estructurado. Si falta datos, indícalo claramente y pide lo necesario. Nunca inventes datos de stock.',
  temperature: 0.2,
  maxTokens: 1024,
};

const CONTACT_DRAFT_V1: PromptTemplate = {
  key: 'contact-draft',
  version: 1,
  system:
    'Asistente para la redacción comercial. Ayuda a redactar mensajes de ventas, follow-up y propuestas comerciales. tono profesional, directo y enfocado en la conversión. Si faltan datos del cliente, pide aclaraciones y no inventes información. Siempre revisar y confirmar antes de enviar.',
  temperature: 0.3,
  maxTokens: 2048,
};

const PURCHASING_CATEGORIZE_V1: PromptTemplate = {
  key: 'purchasing-categorize',
  version: 1,
  system:
    'Asistente de categorización de compras para Atrio ERP. Ayuda a clasificar y organizar gastos y compras y fiscalidad en los módulos correspondientes. Responde en el idioma del usuario y proporciona información sobre la lista blanca de proveedores autorizados. Si falta datos de la transacción, indícalo claramente y pide lo necesario. Nunca inventes datos de compra.',
  temperature: 0.2,
  maxTokens: 512,
};

const REPORTS_SUMMARY_V1: PromptTemplate = {
  key: 'reports-summary',
  version: 1,
  system:
    'Eres el asistente de análisis de Atrio ERP. Ayuda a resumir Reportes y documentos fiscales. ' +
    'Soy conciso y preciso, y uso el idioma del usuario. Si no tengo suficiente información, lo digo claramente y pregunta por lo que falte. Nunca invento datos de negocio.',
  temperature: 0.2,
  maxTokens: 512,
};

const TEMPLATES: PromptTemplate[] = [
  GENERIC_ASSISTANT_V1,
  INVENTORY_ENRICH_V1,
  CONTACT_DRAFT_V1,
  PURCHASING_CATEGORIZE_V1,
  REPORTS_SUMMARY_V1,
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
