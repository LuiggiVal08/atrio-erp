import { Injectable } from '@nestjs/common';
import { AiGlobalDisabledError, AiRateLimitError } from '../domain/ai-errors';

const WINDOW_MS = 60_000;
const DEFAULT_MINUTE_LIMIT = 60;

/** Process-local governance guard: global kill-switch + per-tenant rolling-minute quota. */
@Injectable()
export class AIGovernanceService {
  private readonly windows = new Map<string, number[]>();

  assertAllowed(tenantId: string, env: NodeJS.ProcessEnv = process.env): void {
    if (env.AI_GLOBAL_ENABLED === 'false') {
      throw new AiGlobalDisabledError();
    }
    const raw = env.AI_TENANT_MINUTE_LIMIT ?? String(DEFAULT_MINUTE_LIMIT);
    const limit = Number(raw);
    if (!Number.isFinite(limit) || limit <= 0) return;
    const now = Date.now();
    const key = tenantId || '__platform__';
    const timestamps = (this.windows.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);
    if (timestamps.length >= limit) {
      this.windows.set(key, timestamps);
      throw new AiRateLimitError(limit);
    }
    timestamps.push(now);
    this.windows.set(key, timestamps);
    if (this.windows.size > 1000) {
      for (const [k, list] of this.windows) {
        if (list.length === 0 || now - list[list.length - 1] >= WINDOW_MS) this.windows.delete(k);
      }
    }
  }

  reset(): void {
    this.windows.clear();
  }
}
