import type { CanonicalFiscalPayload } from './canonical-fiscal-document';
import type { FiscalDriverKey } from './fiscal-driver.resolver';
import { FiscalStatus } from './fiscal-state-machine';

export interface FiscalArtifactInput {
  kind: string;
  uri?: string | null;
  content?: string | null;
  checksumSha256?: string | null;
  metadata?: Record<string, unknown>;
}

export interface FiscalSubmissionContext {
  fiscalDocumentId: string;
  tenantId: string;
  documentId: string;
  attempt: number;
  idempotencyKey: string;
  canonicalHash: string;
  payload: CanonicalFiscalPayload;
}

export interface FiscalDriverOutcome {
  status: FiscalStatus;
  fiscalNumber?: string;
  cufe?: string;
  controlNumber?: string;
  qrPayload?: string;
  metadata?: Record<string, unknown>;
  artifacts?: FiscalArtifactInput[];
}

export interface FiscalDriver {
  readonly key: FiscalDriverKey;
  submit(context: FiscalSubmissionContext): Promise<FiscalDriverOutcome>;
  checkStatus?(context: FiscalSubmissionContext): Promise<FiscalDriverOutcome | null>;
}

export class FiscalDriverRegistry {
  private readonly drivers = new Map<FiscalDriverKey, FiscalDriver>();

  register(driver: FiscalDriver): void {
    this.drivers.set(driver.key, driver);
  }

  get(key: FiscalDriverKey): FiscalDriver {
    const driver = this.drivers.get(key);
    if (!driver) {
      throw new Error(`No fiscal driver registered for key: ${key}`);
    }
    return driver;
  }
}
