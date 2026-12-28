import { AIGovernanceService } from '../../../src/core/ai-providers/application/ai-governance.service';
import {
  AiGlobalDisabledError,
  AiRateLimitError,
} from '../../../src/core/ai-providers/domain/ai-errors';

describe('AIGovernanceService', () => {
  let governance: AIGovernanceService;

  beforeEach(() => {
    governance = new AIGovernanceService();
    jest.useRealTimers();
  });

  it('allows requests when AI_GLOBAL_ENABLED is not set or true', () => {
    expect(() => governance.assertAllowed('tenant-1', { AI_GLOBAL_ENABLED: 'true' })).not.toThrow();
    expect(() => governance.assertAllowed('tenant-1', {})).not.toThrow();
  });

  it('throws AiGlobalDisabledError when AI_GLOBAL_ENABLED is false', () => {
    expect(() => governance.assertAllowed('tenant-1', { AI_GLOBAL_ENABLED: 'false' })).toThrow(
      AiGlobalDisabledError,
    );
  });

  it('enforces per-tenant rate limit within 60s window', () => {
    const env = { AI_TENANT_MINUTE_LIMIT: '2' };
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
    expect(() => governance.assertAllowed('tenant-1', env)).toThrow(AiRateLimitError);
  });

  it('resets or expires window after 60 seconds', () => {
    jest.useFakeTimers();
    const env = { AI_TENANT_MINUTE_LIMIT: '1' };
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
    expect(() => governance.assertAllowed('tenant-1', env)).toThrow(AiRateLimitError);

    jest.advanceTimersByTime(60_001);
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
    jest.useRealTimers();
  });

  it('disables quota when limit is <= 0 or NaN', () => {
    const envZero = { AI_TENANT_MINUTE_LIMIT: '0' };
    expect(() => governance.assertAllowed('tenant-1', envZero)).not.toThrow();
    expect(() => governance.assertAllowed('tenant-1', envZero)).not.toThrow();

    const envNaN = { AI_TENANT_MINUTE_LIMIT: 'invalid' };
    expect(() => governance.assertAllowed('tenant-1', envNaN)).not.toThrow();
  });

  it('increments rejection metrics on global disable and rate limit', () => {
    const metrics = { incrementAIGovernanceRejection: jest.fn() };
    const govWithMetrics = new AIGovernanceService(metrics as any);

    expect(() => govWithMetrics.assertAllowed('tenant-1', { AI_GLOBAL_ENABLED: 'false' })).toThrow(
      AiGlobalDisabledError,
    );
    expect(metrics.incrementAIGovernanceRejection).toHaveBeenCalledWith('tenant-1', 'disabled');

    const env = { AI_TENANT_MINUTE_LIMIT: '1' };
    expect(() => govWithMetrics.assertAllowed('tenant-2', env)).not.toThrow();
    expect(() => govWithMetrics.assertAllowed('tenant-2', env)).toThrow(AiRateLimitError);
    expect(metrics.incrementAIGovernanceRejection).toHaveBeenCalledWith('tenant-2', 'rate_limit');
  });

  it('clears state on reset()', () => {
    const env = { AI_TENANT_MINUTE_LIMIT: '1' };
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
    governance.reset();
    expect(() => governance.assertAllowed('tenant-1', env)).not.toThrow();
  });
});
