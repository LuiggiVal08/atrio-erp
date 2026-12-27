import { Injectable, Logger } from '@nestjs/common';
import { aiRequestTimeoutMs } from './ai-timeout.config';

import {
  AIChatInput,
  AIChatResult,
  AIProvider,
  AIProviderConfig,
  AIVisionInput,
  AIVisionResult,
} from '../../domain/ai-provider.interface';

const DEFAULT_MODEL = 'nemotron-3.5-super-vl';

const VISION_PROMPT = `Eres un extractor de datos de facturas y recibos.
Devuelve SOLO un objeto JSON válido, sin markdown ni texto adicional, con esta forma:
{
  "supplier": { "name": string|null, "taxId": string|null, "taxIdType": string|null, "taxIdCountry": string|null },
  "invoice": { "invoiceNumber": string|null, "controlNumber": string|null, "issueDate": string|null, "dueDate": string|null, "currency": string|null, "exchangeRate": number|null },
  "totals": { "subtotal": number|null, "taxAmount": number|null, "discountAmount": number|null, "withholdingAmount": number|null, "total": number|null },
  "lines": [ { "description": string|null, "quantity": number|null, "unitPrice": number|null, "taxRate": number|null, "lineTotal": number|null } ],
  "confidence": number
}
Reglas: fechas en ISO (YYYY-MM-DD); monedas en ISO 4217 (VES, USD, COP); números sin separadores de miles; si un dato no aparece usa null; "confidence" entre 0 y 1.`;

@Injectable()
export class OpenAICompatibleProvider implements AIProvider {
  private readonly logger = new Logger(OpenAICompatibleProvider.name);
  readonly config: AIProviderConfig;
  private readonly configured: boolean;

  constructor(config: AIProviderConfig) {
    this.config = {
      provider: 'openai-compatible',
      baseUrl: config.baseUrl ?? process.env.AI_VISION_BASE_URL,
      apiKey: config.apiKey ?? process.env.AI_VISION_API_KEY,
      model: config.model ?? process.env.AI_VISION_MODEL ?? DEFAULT_MODEL,
    };
    this.configured = Boolean(this.config.baseUrl);
  }

  private baseURL(): string {
    if (!this.configured || !this.config.baseUrl) {
      throw new Error('AI_VISION_BASE_URL is not configured for openai-compatible provider');
    }
    return this.config.baseUrl.replace(/\/$/, '');
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
    };
  }

  async chat(input: AIChatInput): Promise<AIChatResult> {
    const body = {
      model: this.config.model,
      temperature: input.temperature ?? 0,
      max_tokens: input.maxTokens,
      stream: input.stream ?? false,
      messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), aiRequestTimeoutMs());
    try {
      const response = await fetch(`${this.baseURL()}/chat/completions`, {
        method: 'POST',
        headers: this.headers(),
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          `OpenAI-compatible provider responded ${response.status}: ${bodyText.slice(0, 200)}`,
        );
      }
      const payload = await response.json();
      const content = payload.choices?.[0]?.message?.content ?? '';
      return {
        content,
        model: this.config.model!,
        provider: 'openai-compatible',
        usage: payload.usage
          ? {
              promptTokens: payload.usage.prompt_tokens,
              completionTokens: payload.usage.completion_tokens,
              totalTokens: payload.usage.total_tokens,
            }
          : undefined,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async vision(input: AIVisionInput): Promise<AIVisionResult> {
    const dataUri = `data:${input.mimeType};base64,${input.buffer.toString('base64')}`;
    const body = {
      model: this.config.model,
      temperature: 0,
      messages: [
        { role: 'system', content: VISION_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Extrae los datos de esta factura o recibo.' },
            { type: 'image_url', image_url: { url: dataUri } },
          ],
        },
      ],
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), aiRequestTimeoutMs());
    try {
      const response = await fetch(`${this.baseURL()}/chat/completions`, {
        method: 'POST',
        headers: this.headers(),
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          `OpenAI-compatible provider responded ${response.status}: ${bodyText.slice(0, 200)}`,
        );
      }
      const payload = await response.json();
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('OpenAI-compatible provider returned an empty response');
      }
      return {
        text: content,
        model: this.config.model!,
        provider: 'openai-compatible',
        usage: payload.usage
          ? {
              promptTokens: payload.usage.prompt_tokens,
              completionTokens: payload.usage.completion_tokens,
              totalTokens: payload.usage.total_tokens,
            }
          : undefined,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
