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

const TEMPLATES: PromptTemplate[] = [GENERIC_ASSISTANT_V1, REPORTS_SUMMARY_V1];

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
