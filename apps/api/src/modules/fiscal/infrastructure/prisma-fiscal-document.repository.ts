import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { FiscalDocumentStatus, Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import type { FiscalDocumentSource } from '../domain/canonical-fiscal-document';
import type {
  CreateFiscalDocumentInput,
  FiscalDocumentRecord,
  FiscalDocumentRepository,
  FiscalSubmissionUpdate,
} from '../domain/fiscal-document.repository.interface';
import type { FiscalDriverKey } from '../domain/fiscal-driver.resolver';
import { FiscalStatus } from '../domain/fiscal-state-machine';

const STATUS: Record<FiscalStatus, FiscalDocumentStatus> = {
  DRAFT: FiscalDocumentStatus.DRAFT,
  SIGNING: FiscalDocumentStatus.SIGNING,
  SUBMITTED: FiscalDocumentStatus.SUBMITTED,
  AUTHORIZED: FiscalDocumentStatus.AUTHORIZED,
  FAILED: FiscalDocumentStatus.FAILED,
  REJECTED: FiscalDocumentStatus.REJECTED,
  VOIDED: FiscalDocumentStatus.VOIDED,
  NOT_REQUIRED: FiscalDocumentStatus.NOT_REQUIRED,
};

type FiscalDocumentRow = {
  id: string;
  tenantId: string;
  documentId: string;
  driverKey: string;
  status: FiscalDocumentStatus;
  canonicalPayload: Prisma.JsonValue;
  canonicalHash: string;
  schemaVersion: number;
  idempotencyKey: string;
  operationId: string;
  attempt: number;
  fiscalNumber: string | null;
  cufe: string | null;
  controlNumber: string | null;
  qrPayload: string | null;
  metadata: Prisma.JsonValue | null;
  lastError: string | null;
};

@Injectable()
export class PrismaFiscalDocumentRepository implements FiscalDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<FiscalDocumentRecord | null> {
    const row = await this.prisma.fiscalDocument.findUnique({ where: { id } });
    return row ? this.toRecord(row as FiscalDocumentRow) : null;
  }

  async findByDocumentId(documentId: string): Promise<FiscalDocumentRecord | null> {
    const row = await this.prisma.fiscalDocument.findFirst({ where: { documentId } });
    return row ? this.toRecord(row as FiscalDocumentRow) : null;
  }

  async loadSource(documentId: string, tenantId: string): Promise<FiscalDocumentSource | null> {
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, tenantId },
      include: {
        tenant: true,
        lines: { orderBy: { lineNumber: 'asc' } },
        withholdingLines: true,
        salesInvoices: { include: { taxDetails: true, client: true } },
        originalDocument: {
          select: {
            id: true,
            documentNumber: true,
            documentType: true,
            createdAt: true,
            fiscalDocuments: {
              take: 1,
              orderBy: { createdAt: 'desc' },
              select: { fiscalNumber: true, cufe: true },
            },
          },
        },
      },
    });
    if (!document) return null;

    const invoice = document.salesInvoices[0];
    const currencyCode = invoice?.currency ?? document.currency;
    const currency = await this.prisma.currency.findUnique({ where: { code: currencyCode } });

    return {
      tenantId: document.tenantId,
      documentId: document.id,
      documentNumber: document.documentNumber,
      documentType: document.documentType,
      issuedAt: document.createdAt,
      branchId: null,
      tenant: {
        countryCode: document.tenant.country,
        legalName: document.tenant.legalName,
        taxId: document.tenant.taxId,
        fiscalDriverKey: document.tenant.fiscalDriverKey,
      },
      recipient: {
        taxId: invoice?.client.taxId ?? '',
        identificationType: invoice?.client.identificationType ?? null,
        legalName: invoice?.client.legalName ?? '',
        contributorType: invoice?.client.contributorType ?? null,
      },
      currency: currencyCode,
      exchangeRate: invoice?.currencyRate ?? document.exchangeRate ?? null,
      currencyDecimals: currency?.digits ?? 2,
      lines: document.lines.map((line) => ({
        lineNumber: line.lineNumber,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
        taxCode: (line as any).taxCode ?? null,
        taxLocalCode: (line as any).taxLocalCode ?? null,
        discountAmount: line.discountAmount,
        taxAmount: line.taxAmount,
        lineTotal: line.lineTotal,
        taxLiability: line.taxLiability,
      })),
      taxes: [
        ...(invoice?.taxDetails ?? []).map((tax) => ({
          taxType: tax.taxType,
          baseAmount: tax.baseImponible,
          rate: tax.percentage,
          amount: tax.amount,
          isWithholding: tax.isWithholding,
        })),
        ...document.withholdingLines.map((tax) => ({
          taxType: tax.taxType,
          baseAmount: tax.baseAmount,
          rate: tax.taxRate,
          amount: tax.amount,
          isWithholding: true,
        })),
      ],
      totals: {
        subtotal: document.subtotal,
        exemptTotal: document.exemptTotal,
        nonTaxableTotal: document.nonTaxableTotal,
        taxTotal: document.taxTotal,
        transactionTaxTotal: document.transactionTaxTotal,
        grandTotal: document.grandTotal,
      },
      originalDocument: document.originalDocument
        ? {
            documentId: document.originalDocument.id,
            documentNumber: document.originalDocument.documentNumber,
            documentType: document.originalDocument.documentType,
            fiscalNumber: document.originalDocument.fiscalDocuments[0]?.fiscalNumber ?? null,
            cufe: document.originalDocument.fiscalDocuments[0]?.cufe ?? null,
            issuedAt: document.originalDocument.createdAt,
          }
        : null,
      paymentMeans: invoice?.creditDueDate
        ? {
            code: '2',
            meansName: 'Crédito',
            dueDate: invoice.creditDueDate.toISOString().slice(0, 10),
          }
        : { code: '1', meansName: 'Contado' },
      idempotencyKey: `fiscal:${document.id}`,
    };
  }

  async createFiscalDocument(input: CreateFiscalDocumentInput): Promise<FiscalDocumentRecord> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.fiscalDocument.create({
        data: {
          tenantId: input.tenantId,
          documentId: input.documentId,
          countryCode: input.countryCode,
          driverKey: input.driverKey,
          status: FiscalDocumentStatus.DRAFT,
          canonicalPayload: input.canonicalPayload as unknown as Prisma.InputJsonValue,
          canonicalHash: input.canonicalHash,
          schemaVersion: input.schemaVersion,
          idempotencyKey: input.idempotencyKey,
          operationId: input.operationId,
        },
      });
      await this.appendOutboxEvent(tx, {
        tenantId: input.tenantId,
        dedupeKey: `fiscal.document.prepared:${row.id}:0`,
        eventType: 'fiscal.document.prepared',
        aggregateId: row.id,
        payload: {
          documentId: input.documentId,
          driverKey: input.driverKey,
          canonicalHash: input.canonicalHash,
        },
      });
      return this.toRecord(row as FiscalDocumentRow);
    });
  }

  async claimForSigning(
    id: string,
    expectedStatus: FiscalStatus,
    attempt: number,
  ): Promise<boolean> {
    const result = await this.prisma.fiscalDocument.updateMany({
      where: { id, status: STATUS[expectedStatus] },
      data: { status: FiscalDocumentStatus.SIGNING, attempt },
    });
    return result.count === 1;
  }

  async completeSubmission(update: FiscalSubmissionUpdate): Promise<FiscalDocumentRecord> {
    return this.prisma.$transaction(
      async (tx) => {
        const resultData = {
          status: STATUS[update.intermediateStatus ?? update.nextStatus],
          attempt: update.attempt,
          fiscalNumber: update.result.fiscalNumber,
          cufe: update.result.cufe,
          controlNumber: update.result.controlNumber,
          qrPayload: update.result.qrPayload,
          metadata: update.result.metadata as Prisma.InputJsonValue | undefined,
          lastError: update.result.lastError ?? null,
        };

        const first = await tx.fiscalDocument.updateMany({
          where: {
            id: update.fiscalDocumentId,
            status: STATUS[update.expectedStatus],
          },
          data: resultData,
        });
        if (first.count !== 1) {
          throw new Error(
            `Fiscal document ${update.fiscalDocumentId} is no longer in the expected state`,
          );
        }

        if (update.intermediateStatus) {
          const second = await tx.fiscalDocument.updateMany({
            where: {
              id: update.fiscalDocumentId,
              status: STATUS[update.intermediateStatus],
            },
            data: { status: STATUS[update.nextStatus] },
          });
          if (second.count !== 1) {
            throw new Error(
              `Fiscal document ${update.fiscalDocumentId} failed the final transition`,
            );
          }
        }

        const row = await tx.fiscalDocument.findUniqueOrThrow({
          where: { id: update.fiscalDocumentId },
        });

        await tx.salesInvoice.updateMany({
          where: { documentId: row.documentId },
          data: {
            fiscalStatus: update.nextStatus === FiscalStatus.AUTHORIZED ? 'posted' : 'pending',
            fiscalNumber: update.result.fiscalNumber ?? null,
            cufe: update.result.cufe ?? null,
            qrUrl: update.result.qrPayload ?? null,
            dianXml: update.artifacts.find(
              (artifact) => artifact.kind === 'DIAN_APPLICATION_RESPONSE',
            )?.content,
            fiscalError: update.result.lastError ?? null,
            fiscalSentAt:
              update.nextStatus === FiscalStatus.SUBMITTED ||
              update.nextStatus === FiscalStatus.AUTHORIZED
                ? new Date()
                : undefined,
            fiscalPostedAt: update.nextStatus === FiscalStatus.AUTHORIZED ? new Date() : undefined,
          },
        });

        for (const artifact of update.artifacts) {
          const checksumSha256 =
            artifact.checksumSha256 ??
            createHash('sha256')
              .update(artifact.content ?? '')
              .digest('hex');
          await tx.fiscalArtifact.upsert({
            where: {
              fiscalDocumentId_kind_checksumSha256: {
                fiscalDocumentId: update.fiscalDocumentId,
                kind: artifact.kind,
                checksumSha256,
              },
            },
            create: {
              tenantId: update.tenantId,
              fiscalDocumentId: update.fiscalDocumentId,
              kind: artifact.kind,
              uri: artifact.uri ?? null,
              content: artifact.content ?? null,
              checksumSha256,
              metadata: artifact.metadata as Prisma.InputJsonValue | undefined,
            },
            update: {},
          });
        }

        await this.appendOutboxEvent(tx, {
          tenantId: update.tenantId,
          dedupeKey: `${update.eventType}:${update.fiscalDocumentId}:${update.attempt}`,
          eventType: update.eventType,
          aggregateId: update.fiscalDocumentId,
          payload: {
            status: update.nextStatus,
            attempt: update.attempt,
            lastError: update.result.lastError ?? null,
          },
          actorId: update.actorId,
        });

        return this.toRecord(row as FiscalDocumentRow);
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async appendOutboxEvent(
    tx: Prisma.TransactionClient,
    event: {
      tenantId: string;
      dedupeKey: string;
      eventType: string;
      aggregateId: string;
      payload: Record<string, unknown>;
      actorId?: string;
    },
  ): Promise<void> {
    await tx.outboxEvent.upsert({
      where: { dedupeKey: event.dedupeKey },
      create: {
        tenantId: event.tenantId,
        dedupeKey: event.dedupeKey,
        eventType: event.eventType,
        aggregateId: event.aggregateId,
        payload: {
          event: {
            eventType: event.eventType,
            tenantId: event.tenantId,
            aggregateId: event.aggregateId,
            timestamp: new Date().toISOString(),
            triggeredBy: event.actorId ?? null,
            ...event.payload,
          },
        } as unknown as Prisma.InputJsonValue,
      },
      update: {},
    });
  }

  private toRecord(row: FiscalDocumentRow): FiscalDocumentRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      documentId: row.documentId,
      driverKey: row.driverKey as FiscalDriverKey,
      status: row.status as FiscalStatus,
      canonicalPayload: row.canonicalPayload as unknown as FiscalDocumentRecord['canonicalPayload'],
      canonicalHash: row.canonicalHash,
      schemaVersion: row.schemaVersion,
      idempotencyKey: row.idempotencyKey,
      operationId: row.operationId,
      attempt: row.attempt,
      fiscalNumber: row.fiscalNumber,
      cufe: row.cufe,
      controlNumber: row.controlNumber,
      qrPayload: row.qrPayload,
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      lastError: row.lastError,
    };
  }
}
