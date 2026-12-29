# AI Provider & BYO Operational Guide

## Overview

Atrio ERP provides a hybrid AI architecture. Tenants can configure their own LLM provider credentials (Bring Your Own — BYO) or rely on platform-wide environment defaults. All tenant secrets are encrypted at rest using AES-256-GCM.

---

## Architecture & Provider Resolution

`AIProviderResolver` determines which LLM backend to invoke for a given request using the following priority order:
1. **Tenant BYO Configuration**: Enabled tenant configuration stored within `Tenant.settings.aiProvider`.
2. **Platform Default Environment**: Environment fallback variables (`AI_PROVIDER`, `AI_VISION_BASE_URL`, `AI_VISION_API_KEY`, `AI_VISION_MODEL`, etc.).
3. **Not Configured Error**: If neither source is configured or enabled, an `AiNotConfiguredError` is thrown.

---

## Environment Variables & Master Key

The application encryption master key (`APP_ENCRYPTION_KEY`) is mandatory for encrypting and decrypting tenant BYO credentials at rest.
- Accepts 32-byte hex (64 chars), 32-byte base64, or any passphrase (derived with SHA-256).
- **Important**: Changing `APP_ENCRYPTION_KEY` invalidates previously stored tenant secrets.

Platform defaults and governance variables:
```env
AI_PROVIDER=openai-compatible
AI_VISION_BASE_URL=https://your-openai-compatible-endpoint/v1
AI_VISION_API_KEY=<api-key>
AI_VISION_MODEL=nemotron-3.5-super-vl
AI_VERTEX_PROJECT_ID=
AI_VERTEX_LOCATION=
AI_VERTEX_CREDENTIALS=

AI_GLOBAL_ENABLED=true
AI_REQUEST_TIMEOUT_MS=30000
AI_TENANT_MINUTE_LIMIT=60
```

---

## Tenant AI Configuration API

Tenants can manage their AI provider settings via REST endpoints (secured with RBAC):

### 1. Get Configuration
- **Endpoint**: `GET /tenants/:tenantId/ai-config`
- **Required Permission**: `ai-provider:config:read`
- **Response**: Returns current settings with sensitive keys masked (e.g., `***`).

### 2. Update Configuration
- **Endpoint**: `PUT /tenants/:tenantId/ai-config`
- **Required Permission**: `ai-provider:config:update`
- **Payload Shape**:
```json
{
  "provider": "openai-compatible",
  "baseUrl": "https://api.openai.com/v1",
  "model": "gpt-4o",
  "enabled": true,
  "apiKey": "<secret-api-key>",
  "projectId": "",
  "location": "",
  "credentials": ""
}
```

### 3. Test Configuration
- **Endpoint**: `POST /tenants/:tenantId/ai-config/test`
- **Required Permission**: `ai-provider:config:test`
- **Description**: Performs a lightweight test call against the configured provider.

---

## Scoped Assistants & Feature Flags

Scoped assistants are opt-in and controlled via feature flags:
- `AI_ASSISTANTS_ENABLED` (Global kill-switch)
- `AI_ASSISTANT_REPORTS_ENABLED`
- `AI_ASSISTANT_INVENTORY_ENABLED`
- `AI_ASSISTANT_CONTACTS_ENABLED`
- `AI_ASSISTANT_FISCAL_PURCHASING_ENABLED`

### Constraints & Policies
- **File Upload Limits**: Vision processing accepts up to 10 MiB payloads (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`).
- **Data Minimization & PII**: Data sent to LLMs is minimized and redacted.
- **Human Confirmation**: AI suggestions never write directly to transactional database records without explicit human review and confirmation.

---

## Metrics & Troubleshooting

### Prometheus Metrics
- `ai_assistant_requests_total{tenant_id,assistant,status}`
- `ai_assistant_duration_seconds{tenant_id,assistant}`

### Common Typed Errors
- `AI_NOT_CONFIGURED`: Neither tenant BYO nor platform environment AI credentials are available.
- `AI_PROVIDER_ERROR`: Upstream AI provider returned an error or timed out.
- `AI_ASSISTANT_DISABLED`: The requested assistant or global AI kill-switch is disabled.
