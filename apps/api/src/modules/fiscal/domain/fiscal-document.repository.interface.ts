import type { Prisma } from '@prisma/client';
import type { CanonicalFiscalPayload, FiscalDocumentSource } from './canonical-fiscal-document';
import type { FiscalArtifactInput } from './fiscal-driver.interface';
import type { FiscalDriverKey } from './fiscal-driver.resolver';
import type { FiscalStatus } from './fiscal-state-machine';

export const FISCAL_DOCUMENT_REPOSITORY = 'FiscalDocumentRepository';

export interface FiscalDocumentRecord {
  id: string;
  tenantId: string;
  documentId: string;
  driverKey: FiscalDriverKey;
  status: FiscalStatus;
  canonicalPayload: CanonicalFiscalPayload;
  canonicalHash: string;
  schemaVersion: number;
  idempotencyKey: string;
  operationId: string; // immutable business idempotency key
  attempt: number;
  fiscalNumber: string | null;
  cufe: string | null;
  controlNumber: string | null;
  qrPayload: string | null;
  metadata: Record<string, unknown> | null;
  lastError: string | null;
}

export interface CreateFiscalDocumentInput {
  tenantId: string;
  documentId: string;
  countryCode: string;
  driverKey: FiscalDriverKey;
  canonicalPayload: CanonicalFiscalPayload;
  canonicalHash: string;
  schemaVersion: number;
  idempotencyKey: string;
  operationId: string;
}

export interface FiscalSubmissionUpdate {
  fiscalDocumentId: string;
  tenantId: string;
  expectedStatus: FiscalStatus;
  nextStatus: FiscalStatus;
  intermediateStatus?: FiscalStatus;
  attempt: number;
  result: {
    fiscalNumber?: string;
    cufe?: string;
    controlNumber?: string;
    qrPayload?: string;
    metadata?: Record<string, unknown>;
    lastError?: string;
  };
  artifacts: FiscalArtifactInput[];
  eventType: string;
  actorId?: string;
}

export interface FiscalDocumentRepository {
  findById(id: string, tx?: Prisma.TransactionClient): Promise<FiscalDocumentRecord | null>;
  findByDocumentId(documentId: string, tx?: Prisma.TransactionClient): Promise<FiscalDocumentRecord | null>;
  loadSource(documentId: string, tenantId: string): Promise<FiscalDocumentSource | null>;
  createFiscalDocument(
    input: CreateFiscalDocumentInput,
    tx?: Prisma.TransactionClient,
  ): Promise<FiscalDocumentRecord>;
  claimForSigning(
    id: string,
    expectedStatus: FiscalStatus,
    attempt: number,
  ): Promise<boolean>;
  completeSubmission(update: FiscalSubmissionUpdate): Promise<FiscalDocumentRecord>;
}
