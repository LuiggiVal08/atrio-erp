import { ConflictException, NotFoundException } from '@nestjs/common';

import type { FiscalDocumentRepository } from '../domain/fiscal-document.repository.interface';
import type { FiscalDriverRegistry } from '../domain/fiscal-driver.interface';
import { classifyFiscalError } from '../domain/fiscal-error-classification';
import { FiscalStateMachine, FiscalStatus } from '../domain/fiscal-state-machine';

export class SubmitFiscalDocumentUseCase {
  private readonly stateMachine = new FiscalStateMachine();

  constructor(
    private readonly repository: FiscalDocumentRepository,
    private readonly drivers: FiscalDriverRegistry,
  ) {}

  async execute(input: { fiscalDocumentId: string; tenantId: string; actorId?: string }) {
    const record = await this.repository.findById(input.fiscalDocumentId);
    if (!record || record.tenantId !== input.tenantId) {
      throw new NotFoundException('Fiscal document not found');
    }

    this.stateMachine.assertValidTransition(record.status, FiscalStatus.SIGNING);
    const attempt = record.attempt + 1;
    const claimed = await this.repository.claimForSigning(record.id, record.status, attempt);
    if (!claimed) {
      throw new ConflictException('Fiscal document is already being submitted');
    }

    const driver = this.drivers.get(record.driverKey);
    let outcome;
    let failure: string | null = null;
    let failureKind: 'TRANSIENT' | 'DEFINITIVE' | null = null;
    try {
      outcome = await driver.submit({
        fiscalDocumentId: record.id,
        tenantId: record.tenantId,
        documentId: record.documentId,
        attempt,
        idempotencyKey: record.idempotencyKey,
        canonicalHash: record.canonicalHash,
        payload: record.canonicalPayload,
      });
    } catch (error) {
      const classified = classifyFiscalError(error);
      failure = classified.message;
      failureKind = classified.kind;
    }

    if (failure || !outcome) {
      const eventType =
        failureKind === 'TRANSIENT' ? 'fiscal.document.retryable_failed' : 'fiscal.document.failed';
      return this.repository.completeSubmission({
        fiscalDocumentId: record.id,
        tenantId: record.tenantId,
        expectedStatus: FiscalStatus.SIGNING,
        nextStatus: FiscalStatus.FAILED,
        attempt,
        result: {
          lastError: failure ?? 'Fiscal driver returned no outcome',
          metadata: { errorKind: failureKind ?? 'DEFINITIVE' },
        },
        artifacts: [],
        eventType,
        actorId: input.actorId,
      });
    }

    const intermediateStatus =
      outcome.status === FiscalStatus.AUTHORIZED ? FiscalStatus.SUBMITTED : undefined;
    this.stateMachine.assertValidTransition(
      intermediateStatus ?? FiscalStatus.SIGNING,
      outcome.status,
    );

    return this.repository.completeSubmission({
      fiscalDocumentId: record.id,
      tenantId: record.tenantId,
      expectedStatus: FiscalStatus.SIGNING,
      nextStatus: outcome.status,
      intermediateStatus,
      attempt,
      result: {
        fiscalNumber: outcome.fiscalNumber,
        cufe: outcome.cufe,
        controlNumber: outcome.controlNumber,
        qrPayload: outcome.qrPayload,
        metadata: outcome.metadata,
      },
      artifacts: outcome.artifacts ?? [],
      eventType:
        outcome.status === FiscalStatus.SUBMITTED
          ? 'fiscal.document.submitted'
          : 'fiscal.document.authorized',
      actorId: input.actorId,
    });
  }
}
