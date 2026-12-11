import { NotFoundException } from '@nestjs/common';
import type { FiscalDocumentRepository } from '../domain/fiscal-document.repository.interface';
import type { FiscalDriverRegistry } from '../domain/fiscal-driver.interface';
import { classifyFiscalError } from '../domain/fiscal-error-classification';
import { FiscalStateMachine, FiscalStatus } from '../domain/fiscal-state-machine';

export class CheckFiscalDocumentStatusUseCase {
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
    if (record.status !== FiscalStatus.SUBMITTED) return record;

    const driver = this.drivers.get(record.driverKey);
    if (!driver.checkStatus) return record;

    let outcome;
    try {
      outcome = await driver.checkStatus({
        fiscalDocumentId: record.id,
        tenantId: record.tenantId,
        documentId: record.documentId,
        attempt: record.attempt,
        idempotencyKey: record.idempotencyKey,
        canonicalHash: record.canonicalHash,
        payload: record.canonicalPayload,
        metadata: record.metadata,
      } as any);
    } catch (error) {
      const classified = classifyFiscalError(error);
      return this.repository.completeSubmission({
        fiscalDocumentId: record.id,
        tenantId: record.tenantId,
        expectedStatus: FiscalStatus.SUBMITTED,
        nextStatus: FiscalStatus.FAILED,
        attempt: record.attempt,
        result: {
          lastError: classified.message,
          metadata: { ...(record.metadata ?? {}), errorKind: classified.kind },
        },
        artifacts: [],
        eventType:
          classified.kind === 'TRANSIENT'
            ? 'fiscal.document.retryable_failed'
            : 'fiscal.document.failed',
        actorId: input.actorId,
      });
    }

    if (!outcome) return record;
    this.stateMachine.assertValidTransition(FiscalStatus.SUBMITTED, outcome.status);

    return this.repository.completeSubmission({
      fiscalDocumentId: record.id,
      tenantId: record.tenantId,
      expectedStatus: FiscalStatus.SUBMITTED,
      nextStatus: outcome.status,
      attempt: record.attempt,
      result: {
        fiscalNumber: outcome.fiscalNumber ?? record.fiscalNumber ?? undefined,
        cufe: outcome.cufe ?? record.cufe ?? undefined,
        qrPayload: outcome.qrPayload ?? record.qrPayload ?? undefined,
        metadata: { ...(record.metadata ?? {}), ...(outcome.metadata ?? {}) },
      },
      artifacts: outcome.artifacts ?? [],
      eventType:
        outcome.status === FiscalStatus.AUTHORIZED
          ? 'fiscal.document.authorized'
          : 'fiscal.document.failed',
      actorId: input.actorId,
    });
  }
}
