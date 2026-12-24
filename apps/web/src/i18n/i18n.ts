import en from './en.json';
import es from './es.json';

interface NestedRecord {
  [key: string]: string | NestedRecord;
}

const locales: Record<string, NestedRecord> = { es, en };

function resolveNested(obj: NestedRecord, keys: string[]): string | null {
  let current: unknown = obj;
  for (const k of keys) {
    if (current == null || typeof current !== 'object') return null;
    current = (current as NestedRecord)[k];
  }
  return typeof current === 'string' ? current : null;
}

export function t(
  key: string,
  locale: string = 'es',
  params?: Record<string, string | number>,
): string {
  const keys = key.split('.');
  const result = resolveNested(locales[locale], keys) ?? resolveNested(locales['es'], keys) ?? key;
  if (!params) return result;
  return result.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] !== undefined ? String(params[name]) : match,
  );
}
