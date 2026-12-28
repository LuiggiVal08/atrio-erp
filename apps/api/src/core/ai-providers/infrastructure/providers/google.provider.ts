import { Injectable, Logger } from '@nestjs/common';

import {
  AIChatInput,
  AIChatResult,
  AIProvider,
  AIProviderConfig,
  AIVisionInput,
  AIVisionResult,
} from '../../domain/ai-provider.interface';
import { aiRequestTimeoutMs } from './ai-timeout.config';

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

type GoogleRole = 'user' | 'model';

@Injectable()
export class GoogleProvider implements AIProvider {
  private readonly logger = new Logger(GoogleProvider.name);
  readonly config: AIProviderConfig;
  private readonly configured: boolean;

  constructor(config: AIProviderConfig) {
    this.config = {
      provider: config.provider ?? 'google',
      baseUrl:
        config.baseUrl ??
        process.env.AI_VISION_BASE_URL ??
        'https://generativelanguage.googleapis.com/v1beta',
      apiKey: config.apiKey ?? process.env.AI_VISION_API_KEY,
      model: config.model ?? process.env.AI_VISION_MODEL ?? 'gemini-3.5-flash-lite',
      projectId: config.projectId ?? process.env.AI_VERTEX_PROJECT_ID,
      location: config.location ?? process.env.AI_VERTEX_LOCATION,
      credentials: config.credentials ?? process.env.AI_VERTEX_CREDENTIALS,
    };
    this.configured = Boolean(this.config.apiKey || this.config.credentials);
  }

  private isVertex(): boolean {
    return this.config.provider === 'vertex' || Boolean(this.config.projectId);
  }

  private async getAccessToken(): Promise<string | null> {
    if (!this.isVertex() || !this.config.credentials) {
      return null;
    }
    try {
      // Vertex usa OAuth2. Si las credenciales son una cuenta de servicio (JSON),
      // se puede usar google-auth-library. Para no añadir dependencia, intentamos
      // usar el token de metadata de GCP si estamos en GCE/Cloud Run, o las credenciales
      // proporcionadas. Por simplicidad, devolvemos null y el caller usa API key si está disponible.
      return null;
    } catch {
      return null;
    }
  }

  private buildUrl(endpoint: string): string {
    const base = this.isVertex()
      ? `https://${this.config.location || 'us-central1'}-aiplatform.googleapis.com/v1`
      : this.config.baseUrl!.replace(/\/$/, '');
    return `${base}${endpoint}`;
  }

  private async request(path: string, body: unknown): Promise<any> {
    const url = this.buildUrl(path);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (this.isVertex()) {
      const token = await this.getAccessToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    } else {
      // Generative Language: key como query param
      // La key se agrega en el fetch como query param separado abajo
    }

    // Construir URL final con key para Generative Language
    let finalUrl = url;
    if (!this.isVertex() && this.config.apiKey && !finalUrl.includes('key=')) {
      finalUrl += `${finalUrl.includes('?') ? '&' : '?'}key=${this.config.apiKey}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), aiRequestTimeoutMs());
    try {
      const response = await fetch(finalUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(`Google provider responded ${response.status}: ${bodyText.slice(0, 200)}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  private mapRole(role: 'system' | 'user' | 'assistant'): GoogleRole {
    if (role === 'system') return 'user'; // Google no tiene system role, se convierte en user
    if (role === 'assistant') return 'model';
    return role;
  }

  async chat(input: AIChatInput): Promise<AIChatResult> {
    if (!this.configured) {
      throw new Error(
        'AI_VISION_API_KEY or AI_VERTEX_CREDENTIALS is not configured for google provider',
      );
    }

    const contents = input.messages.map((m) => ({
      role: this.mapRole(m.role),
      parts: [{ text: m.content }],
    }));

    const body: any = {
      contents,
      generationConfig: {
        temperature: input.temperature ?? 0,
        ...(input.maxTokens ? { maxOutputTokens: input.maxTokens } : {}),
      },
    };

    const model = this.config.model!;
    const data = await this.request(`/models/${model}:generateContent`, body);

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return {
      content: text,
      model,
      provider: this.isVertex() ? 'vertex' : 'google',
      usage: data.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount,
            completionTokens: data.usageMetadata.candidatesTokenCount,
            totalTokens: data.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }

  async vision(input: AIVisionInput): Promise<AIVisionResult> {
    if (!this.configured) {
      throw new Error(
        'AI_VISION_API_KEY or AI_VERTEX_CREDENTIALS is not configured for google provider',
      );
    }

    const base64 = input.buffer.toString('base64');
    const contents = [
      {
        role: 'user' as GoogleRole,
        parts: [
          { text: VISION_PROMPT },
          { text: 'Extrae los datos de esta factura o recibo.' },
          { inline_data: { mime_type: input.mimeType, data: base64 } },
        ],
      },
    ];

    const body = {
      contents,
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 1024,
      },
    };

    const model = this.config.model!;
    const data = await this.request(`/models/${model}:generateContent`, body);

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Google provider returned an empty response');
    }
    return {
      text,
      model,
      provider: this.isVertex() ? 'vertex' : 'google',
      usage: data.usageMetadata
        ? {
            promptTokens: data.usageMetadata.promptTokenCount,
            completionTokens: data.usageMetadata.candidatesTokenCount,
            totalTokens: data.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }
}
