import { Injectable, Logger } from '@nestjs/common';

import {
  VisionExtractionAdapter,
  VisionExtractionInput,
  VisionExtractionResult,
} from '../domain/vision-extraction.adapter';

const EXTRACTION_PROMPT = `Eres un extractor de datos de facturas y recibos.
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
export class OpenAiCompatibleVisionAdapter implements VisionExtractionAdapter {
  private readonly logger = new Logger(OpenAiCompatibleVisionAdapter.name);

  async extract(input: VisionExtractionInput): Promise<VisionExtractionResult> {
    const baseUrl = process.env.AI_VISION_BASE_URL;
    const apiKey = process.env.AI_VISION_API_KEY;
    const model = process.env.AI_VISION_MODEL || 'nemotron-3.5-super-vl';

    if (!baseUrl) {
      throw new Error('AI_VISION_BASE_URL is not configured');
    }

    const dataUri = `data:${input.mimeType};base64,${input.buffer.toString('base64')}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);

    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: [
            { role: 'system', content: EXTRACTION_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Extrae los datos de esta factura o recibo.' },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
        }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Vision provider responded ${response.status}: ${body.slice(0, 200)}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('Vision provider returned an empty response');
      }

      const parsed = this.parseJson(content);
      const confidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.min(Math.max(parsed.confidence, 0), 1)
          : null;

      return { fields: parsed, confidence, provider: 'openai-compatible', model };
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseJson(content: string): Record<string, unknown> {
    const trimmed = content
      .trim()
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/, '')
      .trim();
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Vision response is not a JSON object');
      }
      return parsed as Record<string, unknown>;
    } catch {
      this.logger.warn('Could not parse vision response as JSON');
      throw new Error('Vision provider returned invalid JSON');
    }
  }
}
