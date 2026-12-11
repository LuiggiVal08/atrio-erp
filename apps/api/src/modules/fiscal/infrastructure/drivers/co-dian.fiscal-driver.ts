import { createHash } from 'node:crypto';

import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import type {
  FiscalDriver,
  FiscalDriverOutcome,
  FiscalSubmissionContext,
} from '@/modules/fiscal/domain/fiscal-driver.interface';
import { FiscalSubmissionError } from '@/modules/fiscal/domain/fiscal-error-classification';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

export interface DianSubmissionResponse {
  accepted: boolean;
  pending?: boolean;
  cufe?: string;
  cude?: string;
  qrPayload?: string;
  xml?: string;
  applicationResponseXml?: string;
  attachedDocumentXml?: string;
  trackId?: string;
  error?: string;
  raw?: Record<string, unknown>;
}

export interface DianGateway {
  submit(payload: CanonicalFiscalPayload, idempotencyKey: string): Promise<DianSubmissionResponse>;
  getStatus?(trackId: string): Promise<DianSubmissionResponse>;
}

export class CoDianFiscalDriver implements FiscalDriver {
  readonly key = 'co_dian' as const;

  constructor(private readonly gateway: DianGateway) {}

  async submit(context: FiscalSubmissionContext): Promise<FiscalDriverOutcome> {
    const response = await this.gateway.submit(context.payload, context.idempotencyKey);
    return this.toOutcome(response);
  }

  async checkStatus(
    context: FiscalSubmissionContext & { metadata?: Record<string, unknown> | null },
  ): Promise<FiscalDriverOutcome | null> {
    if (!this.gateway.getStatus) return null;
    const trackId = context.metadata?.trackId;
    if (!trackId) return null;
    const response = await this.gateway.getStatus(String(trackId));
    if (response.pending || (response.raw?.errorKind === 'TRANSIENT' && !response.accepted))
      return null;
    if (!response.accepted && !response.applicationResponseXml) return null;
    return this.toOutcome(response);
  }

  private toOutcome(response: DianSubmissionResponse): FiscalDriverOutcome {
    if (!response.accepted) {
      const kind = response.raw?.errorKind === 'TRANSIENT' ? 'TRANSIENT' : 'DEFINITIVE';
      throw new FiscalSubmissionError(
        response.error ?? 'DIAN rejected the fiscal document',
        kind,
        'DIAN_REJECTED',
        response.raw,
      );
    }

    const artifacts = [];
    if (response.xml) {
      artifacts.push({
        kind: 'DIAN_SIGNED_XML',
        content: response.xml,
        checksumSha256: createHash('sha256').update(response.xml).digest('hex'),
      });
    }
    if (response.applicationResponseXml) {
      artifacts.push({
        kind: 'DIAN_APPLICATION_RESPONSE',
        content: response.applicationResponseXml,
        checksumSha256: createHash('sha256').update(response.applicationResponseXml).digest('hex'),
      });
    }
    if (response.attachedDocumentXml) {
      artifacts.push({
        kind: 'DIAN_ATTACHED_DOCUMENT',
        content: response.attachedDocumentXml,
        checksumSha256: createHash('sha256').update(response.attachedDocumentXml).digest('hex'),
      });
    }

    const pending =
      response.pending === true || (!!response.trackId && !response.applicationResponseXml);
    return {
      status: pending ? FiscalStatus.SUBMITTED : FiscalStatus.AUTHORIZED,
      cufe: response.cufe ?? response.cude,
      qrPayload: response.qrPayload,
      metadata: {
        raw: response.raw ?? null,
        trackId: response.trackId ?? null,
        cude: response.cude ?? null,
      },
      artifacts,
    };
  }
}
