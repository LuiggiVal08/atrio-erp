# ADR-0023 — Hybrid AI Provider Resolution & BYO Tenant Governance

**Status**: Accepted
**Date**: 2026-12-27
**Context**: AI Assistant & Vision Integration / Multi-tenant SaaS / BYO LLM credentials

## Decision

Atrio ERP implements a hybrid AI provider resolution strategy. Tenants may optionally provide their own LLM provider credentials (BYO model), while the platform provides robust default environment credentials when tenant-specific settings are absent.

### 1. Hybrid Resolution Order & Caching
`AIProviderResolver` resolves AI client instances in the following order:
1. **Tenant BYO Config**: Enabled tenant configuration stored in `Tenant.settings.aiProvider`, containing provider key, base URL, model name, and encrypted secrets (`apiKey` / `credentials` encrypted via AES-256-GCM using `APP_ENCRYPTION_KEY`). No dedicated database table is used; settings are stored within tenant JSONB settings.
2. **Platform Default Env**: Fallback environment variables (`AI_PROVIDER`, `AI_VISION_BASE_URL`, `AI_VISION_API_KEY`, `AI_VISION_MODEL`, `AI_VERTEX_PROJECT_ID`, `AI_VERTEX_LOCATION`, `AI_VERTEX_CREDENTIALS`).
3. **Unconfigured Error**: If neither source is configured or enabled, throws `AiNotConfiguredError`.

Resolution is lazy, never causes application boot failure on missing keys, and is cached per `tenantId + sha256(config)` to avoid redundant decryption and initialization overhead.

### 2. Security & Secret Protection
- Tenant secrets are encrypted at rest using AES-256-GCM via `APP_ENCRYPTION_KEY`.
- API endpoints (`GET/PUT /tenants/:tenantId/ai-config`) mask secrets (e.g., returning `***` or omitting sensitive keys) and never expose plaintext API keys or service account credentials in responses.
- `AuditInterceptor` automatically redacts `apiKey`, `apiKeyEnc`, `credentials`, and `credentialsEnc` from audit logs.
- Rotating `APP_ENCRYPTION_KEY` invalidates stored tenant secrets, requiring re-entry.

### 3. RBAC & Management Endpoints
Dedicated endpoints guard AI configuration and testing:
- `GET /tenants/:tenantId/ai-config` (requires `ai-provider:config:read`)
- `PUT /tenants/:tenantId/ai-config` (requires `ai-provider:config:update`)
- `POST /tenants/:tenantId/ai-config/test` (requires `ai-provider:config:test`)

### 4. Scoped Assistants & Architecture Rules
- All scoped assistants (`reports-summary/v1`, `inventory-enrich/v1`, `photo-read`, `contact-draft/v1`, `purchasing-categorize/v1`) are strictly opt-in via feature flags (`AI_ASSISTANTS_ENABLED` global kill-switch plus module-specific flags).
- All AI suggestions require human confirmation before persistence or execution; AI never writes directly to transactional database records without explicit user review.
- Each consuming module implements its own adapter and use case; direct SDK calls inside controllers or shared domain code are prohibited.
- Data sent to LLMs undergoes strict data minimization and PII redaction.

### 5. Quotas, Timeouts & Metrics
- Global limits and timeouts protect resources (`AI_GLOBAL_ENABLED`, `AI_REQUEST_TIMEOUT_MS`, `AI_TENANT_MINUTE_LIMIT`).
- Prometheus metrics (`ai_assistant_requests_total{tenant_id,assistant,status}`, `ai_assistant_duration_seconds{tenant_id,assistant}`) track usage and latency.

## Rationale

A hybrid approach gives enterprise tenants flexibility to use their own high-security or custom LLM endpoints (BYO) while ensuring standard tenants work out of the box using platform infrastructure. Storing encrypted settings within tenant JSONB avoids complex relational schema migrations while preserving strict type safety via Zod validation. Masking secrets and redacting audit logs prevent credential leakage across multi-tenant boundaries.

## Consequences

### Positive
- Flexible multi-tenant AI adoption (BYO vs Platform default).
- Zero startup failure if AI keys are missing or misconfigured.
- High security: AES-256-GCM encryption at rest, masked responses, and audit log redaction.
- Clear separation of concerns: module adapters, use cases, and centralized resolution.

### Negative
- Rate limiting quota enforcement currently operates in-memory per single instance (unclustered distributed window limitation).
- Key rotation on `APP_ENCRYPTION_KEY` invalidates previously encrypted tenant secrets.
- Streaming responses are not supported in the initial version.

## Verification

- `AIProviderResolver` correctly falls back from tenant BYO to platform environment defaults and throws typed errors when unconfigured.
- Encryption/decryption correctly round-trips via AES-256-GCM with `APP_ENCRYPTION_KEY`.
- API endpoints correctly mask secrets and enforce RBAC permissions (`ai-provider:config:*`).
- Audit interceptor successfully redacts sensitive fields.
