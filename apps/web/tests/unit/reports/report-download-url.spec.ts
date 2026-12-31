import { afterEach, describe, expect, it, vi } from 'vitest';

import { toAbsoluteDownloadUrl } from '@/modules/reports/views/ReportHistoryView';

describe('toAbsoluteDownloadUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('leaves absolute presigned MinIO URLs untouched', () => {
    const signed = 'http://localhost:9000/reports-tenant/export.pdf?X-Amz-Signature=abc';
    expect(toAbsoluteDownloadUrl(signed)).toBe(signed);
  });

  it('joins relative API paths without duplicating the base', () => {
    expect(toAbsoluteDownloadUrl('/api/v1/reports/history/1/download')).toBe(
      'http://localhost:3000/api/v1/reports/history/1/download',
    );
  });

  it('joins bare relative paths onto the API base', () => {
    expect(toAbsoluteDownloadUrl('/reports/history/1/download')).toBe(
      'http://localhost:3000/api/v1/reports/history/1/download',
    );
  });

  it('resolves a relative API base against window.location.origin', async () => {
    vi.stubEnv('VITE_API_URL', '');
    vi.resetModules();
    const { toAbsoluteDownloadUrl: resolve } =
      await import('@/modules/reports/views/ReportHistoryView');

    expect(resolve('/api/v1/reports/history/1/download')).toBe(
      'http://localhost:3000/api/v1/reports/history/1/download',
    );
    expect(resolve('/reports/history/1/download')).toBe(
      'http://localhost:3000/api/v1/reports/history/1/download',
    );
  });
});
