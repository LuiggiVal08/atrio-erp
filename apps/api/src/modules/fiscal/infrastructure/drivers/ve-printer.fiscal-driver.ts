import { createHash } from 'node:crypto';
import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import type {
  FiscalDriver,
  FiscalDriverOutcome,
  FiscalSubmissionContext,
} from '@/modules/fiscal/domain/fiscal-driver.interface';
import type { FiscalDriverKey } from '@/modules/fiscal/domain/fiscal-driver.resolver';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

import type { FiscalArtifactInput } from '@/modules/fiscal/domain/fiscal-driver.interface';

export interface VePrinterResponse {
  controlNumber?: string;
  fiscalNumber?: string;
  receipt?: string;
  authorized?: boolean;
  raw?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  artifacts?: FiscalArtifactInput[];
}

export interface VePrintGateway {
  print(payload: CanonicalFiscalPayload, idempotencyKey: string): Promise<VePrinterResponse>;
}

export class VeFiscalPrinterDriver implements FiscalDriver {
  constructor(
    readonly key: Extract<FiscalDriverKey, 've_imprenta' | 've_maquina'>,
    private readonly gateway: VePrintGateway,
  ) {}

  async submit(context: FiscalSubmissionContext): Promise<FiscalDriverOutcome> {
    const response = await this.gateway.print(context.payload, context.idempotencyKey);
    const legacyArtifacts = response.receipt
      ? [
          {
            kind: 'VE_PRINTER_RESPONSE',
            content: response.receipt,
            checksumSha256: createHash('sha256').update(response.receipt).digest('hex'),
            metadata: { controlNumber: response.controlNumber ?? null },
          },
        ]
      : [];
    const artifacts = response.artifacts?.length ? response.artifacts : legacyArtifacts;

    return {
      status: response.authorized === false ? FiscalStatus.SUBMITTED : FiscalStatus.AUTHORIZED,
      fiscalNumber: response.fiscalNumber,
      controlNumber: response.controlNumber,
      metadata: { modality: this.key, ...(response.metadata ?? {}) },
      artifacts,
    };
  }
}
