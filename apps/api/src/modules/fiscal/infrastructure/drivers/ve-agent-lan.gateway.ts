import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import type { FiscalArtifactInput } from '@/modules/fiscal/domain/fiscal-driver.interface';

import type { VePrintGateway, VePrinterResponse } from './ve-printer.fiscal-driver';

interface VeAgentHealth {
  status: string;
  printerSerial?: string;
  firmware?: string;
  paperStatus?: string;
  pendingZReport?: boolean;
}

interface VeAgentDocumentResponse {
  status: string;
  printerSerial?: string;
  fiscalDocumentNumber?: string;
  controlNumber?: string;
  zReportNumber?: string;
  printedAt?: string;
  rawPrinterFrame?: string;
  error?: string;
}

export class VeAgentHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'VeAgentHttpError';
  }
}

@Injectable()
export class VeAgentLanGateway implements VePrintGateway {
  private readonly baseUrl = process.env.VE_FISCAL_AGENT_URL ?? 'http://127.0.0.1:9100';
  private readonly apiKey = process.env.VE_FISCAL_AGENT_KEY ?? 'dev_ve_agent_key_001';
  private readonly timeoutMs = Number(process.env.VE_FISCAL_AGENT_TIMEOUT_MS ?? '15000');

  async print(payload: CanonicalFiscalPayload, idempotencyKey: string): Promise<VePrinterResponse> {
    await this.health();
    const requestBody = this.mapRequest(payload, idempotencyKey);
    const requestContent = JSON.stringify(requestBody);
    const response = await this.postDocument(requestBody, idempotencyKey);
    const responseContent = JSON.stringify(response);

    return {
      controlNumber: response.controlNumber,
      fiscalNumber: response.fiscalDocumentNumber,
      authorized: response.status === 'AUTHORIZED',
      raw: response as unknown as Record<string, unknown>,
      metadata: {
        printerSerial: response.printerSerial ?? null,
        zReportNumber: response.zReportNumber ?? null,
      },
      artifacts: this.artifacts(requestContent, responseContent, response),
    };
  }

  async health(): Promise<VeAgentHealth> {
    return this.request<VeAgentHealth>('GET', '/v1/health');
  }

  private async postDocument(
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<VeAgentDocumentResponse> {
    return this.request<VeAgentDocumentResponse>(
      'POST',
      '/v1/fiscal/documents',
      body,
      { 'X-Idempotency-Key': idempotencyKey },
      (status, parsed) => this.replayFromConflict(status, parsed),
    );
  }

  private replayFromConflict(status: number, parsed: unknown): VeAgentDocumentResponse | undefined {
    if (status !== 409 || !parsed || typeof parsed !== 'object') return undefined;
    const response = parsed as Record<string, unknown>;
    const authorized = response.status === 'AUTHORIZED';
    const hasFiscalIdentity =
      typeof response.fiscalDocumentNumber === 'string' ||
      typeof response.controlNumber === 'string';
    if (!authorized || !hasFiscalIdentity) return undefined;
    return response as unknown as VeAgentDocumentResponse;
  }

  private mapRequest(
    payload: CanonicalFiscalPayload,
    idempotencyKey: string,
  ): Record<string, unknown> {
    return {
      operationId: idempotencyKey,
      documentType: this.mapDocumentType(payload.documentType),
      internalNumber: payload.documentNumber,
      issuedAt: payload.issuedAt,
      currency: payload.currency,
      exchangeRate:
        payload.exchangeRate == null
          ? null
          : { rate: payload.exchangeRate.toFixed(4), source: 'BCV' },
      customer: {
        taxId: payload.recipient.taxId,
        name: payload.recipient.legalName,
        address: null,
      },
      lines: payload.lines.map((line) => ({
        sku: String(line.lineNumber),
        description: line.description,
        quantity: line.quantity.toFixed(3),
        unitPrice: line.unitPrice.toFixed(2),
        taxCode:
          line.taxLocalCode ??
          (line.taxRate === 31
            ? 'A'
            : line.taxRate === 8
              ? 'R'
              : line.taxLiability === 'EXENTO'
                ? 'E'
                : 'G'),
        taxRate: line.taxRate.toFixed(2),
        taxAmount: line.taxAmount.toFixed(2),
        lineTotal: line.lineTotal.toFixed(2),
      })),
      totals: {
        exemptAmount: payload.totals.exemptTotal.toFixed(2),
        taxableBase: payload.totals.subtotal.toFixed(2),
        taxAmount: payload.totals.taxTotal.toFixed(2),
        grandTotal: payload.totals.grandTotal.toFixed(2),
      },
      referenceDocument: payload.previousDocument
        ? {
            documentNumber: payload.previousDocument.documentNumber,
            fiscalNumber: payload.previousDocument.fiscalNumber,
          }
        : null,
    };
  }

  private mapDocumentType(type: string): 'INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE' {
    if (type === 'credit_note') return 'CREDIT_NOTE';
    if (type === 'debit_note') return 'DEBIT_NOTE';
    return 'INVOICE';
  }

  private artifacts(
    requestContent: string,
    responseContent: string,
    response: VeAgentDocumentResponse,
  ): FiscalArtifactInput[] {
    return [
      {
        kind: 'VE_AGENT_REQUEST',
        content: requestContent,
        checksumSha256: createHash('sha256').update(requestContent).digest('hex'),
      },
      {
        kind: 'VE_AGENT_RESPONSE',
        content: responseContent,
        checksumSha256: createHash('sha256').update(responseContent).digest('hex'),
        metadata: {
          printerSerial: response.printerSerial ?? null,
          fiscalDocumentNumber: response.fiscalDocumentNumber ?? null,
          controlNumber: response.controlNumber ?? null,
          zReportNumber: response.zReportNumber ?? null,
        },
      },
    ];
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
    extraHeaders: Record<string, string> = {},
    onError?: (status: number, parsed: unknown) => T | undefined,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Fiscal-Agent-Key': this.apiKey,
          ...extraHeaders,
        },
        ...(method === 'POST' && body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      const text = await response.text();
      const parsed = text ? (JSON.parse(text) as unknown) : undefined;
      if (!response.ok) {
        const recovered = onError?.(response.status, parsed);
        if (recovered !== undefined) return recovered;
        throw new VeAgentHttpError(
          response.status,
          `VE fiscal agent ${method} ${path} failed with ${response.status}`,
          parsed,
        );
      }
      return parsed as T;
    } catch (error) {
      if (error instanceof VeAgentHttpError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new VeAgentHttpError(503, `VE fiscal agent unavailable: ${message}`);
    } finally {
      clearTimeout(timeout);
    }
  }
}
