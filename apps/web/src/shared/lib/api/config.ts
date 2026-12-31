export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_URL || '/api/v1').trim().replace(/\/+$/, '');
}

export const API_BASE_URL = getApiBaseUrl();

function normalizePath(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  const withoutApiV1 = withSlash.replace(/^\/api\/v1(?=\/|$|\?)/, '');
  return withoutApiV1.replace(/\/+(?=\?|$)/, '') || '/';
}

export function resolveApiUrl(path: string): string {
  return `${getApiBaseUrl()}${normalizePath(path)}`;
}
