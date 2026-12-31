import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getApiBaseUrl, resolveApiUrl } from '@/shared/lib/api/config';

describe('API config', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('getApiBaseUrl', () => {
    it('defaults to /api/v1 when VITE_API_URL is not set', () => {
      expect(getApiBaseUrl()).toBe('/api/v1');
    });
  });

  describe('resolveApiUrl', () => {
    it('uses default /api/v1 base when VITE_API_URL is not set', () => {
      expect(resolveApiUrl('/auth/login')).toBe('/api/v1/auth/login');
    });

    it('overrides with absolute VITE_API_URL without /api/v1', () => {
      vi.stubEnv('VITE_API_URL', 'https://api.example.com');
      expect(resolveApiUrl('/auth/login')).toBe('https://api.example.com/auth/login');
    });

    it('overrides with absolute VITE_API_URL with /api/v1', () => {
      vi.stubEnv('VITE_API_URL', 'https://api.example.com/api/v1');
      expect(resolveApiUrl('/auth/login')).toBe('https://api.example.com/api/v1/auth/login');
    });

    it('does not duplicate /api/v1 when path already starts with it', () => {
      expect(resolveApiUrl('/api/v1/auth/login')).toBe('/api/v1/auth/login');
      vi.stubEnv('VITE_API_URL', 'https://api.example.com/api/v1');
      expect(resolveApiUrl('/api/v1/auth/login')).toBe('https://api.example.com/api/v1/auth/login');
    });

    it('normalizes trailing slash in VITE_API_URL', () => {
      vi.stubEnv('VITE_API_URL', 'https://api.example.com/api/v1/');
      expect(resolveApiUrl('/auth/login')).toBe('https://api.example.com/api/v1/auth/login');
    });

    it('handles query strings', () => {
      expect(resolveApiUrl('/admin/tenants/check-slug?slug=x')).toBe(
        '/api/v1/admin/tenants/check-slug?slug=x',
      );
    });

    it('handles path without leading slash', () => {
      expect(resolveApiUrl('auth/login')).toBe('/api/v1/auth/login');
    });

    it('handles trailing slash in path', () => {
      expect(resolveApiUrl('/auth/login/')).toBe('/api/v1/auth/login');
    });
  });
});
