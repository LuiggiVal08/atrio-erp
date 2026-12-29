import { aiRequestTimeoutMs } from '@/core/ai-providers/infrastructure/providers/ai-timeout.config';

describe('aiRequestTimeoutMs', () => {
  const originalEnv = process.env.AI_REQUEST_TIMEOUT_MS;

  afterEach(() => {
    process.env.AI_REQUEST_TIMEOUT_MS = originalEnv;
  });

  it('returns default 30000 when env is not set', () => {
    delete process.env.AI_REQUEST_TIMEOUT_MS;
    expect(aiRequestTimeoutMs({})).toBe(30_000);
  });

  it('returns custom numeric value from env', () => {
    expect(aiRequestTimeoutMs({ AI_REQUEST_TIMEOUT_MS: '15000' })).toBe(15_000);
  });

  it('clamps values below minimum or above maximum', () => {
    expect(aiRequestTimeoutMs({ AI_REQUEST_TIMEOUT_MS: '500' })).toBe(1_000);
    expect(aiRequestTimeoutMs({ AI_REQUEST_TIMEOUT_MS: '500000' })).toBe(300_000);
  });

  it('returns default on invalid or zero numbers', () => {
    expect(aiRequestTimeoutMs({ AI_REQUEST_TIMEOUT_MS: '0' })).toBe(30_000);
    expect(aiRequestTimeoutMs({ AI_REQUEST_TIMEOUT_MS: 'abc' })).toBe(30_000);
  });
});
