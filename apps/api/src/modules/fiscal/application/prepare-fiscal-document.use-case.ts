import { NotFoundException } from '@nestjs/common';

import { assembleCanonicalFiscalDocument } from '../domain/canonical-fiscal-document';
import type { FiscalDocumentRepository } from '../domain/fiscal-document.repository.interface';
import { FiscalDriverResolver } from '../domain/fiscal-driver.resolver';

export class PrepareFiscalDocumentUseCase {
  private readonly resolver = new FiscalDriverResolver();

  constructor(private readonly repository: FiscalDocumentRepository) {}

  async execute(input: { documentId: string; tenantId: string }) {
    const existing = await this.repository.findByDocumentId(input.documentId);
    if (existing) return existing;

    const source = await this.repository.loadSource(input.documentId, input.tenantId);
    if (!source) throw new NotFoundException('Document not found for fiscal processing');

    const { countryCode, driverKey } = this.resolver.resolve({
      countryCode: source.tenant.countryCode,
      configuredKey: source.tenant.fiscalDriverKey,
    });
    const { payload, hash } = assembleCanonicalFiscalDocument(source);

    return this.repository.createFiscalDocument({
      tenantId: source.tenantId,
      documentId: source.documentId,
      countryCode,
      driverKey,
      canonicalPayload: payload,
      canonicalHash: hash,
      schemaVersion: payload.schemaVersion,
      idempotencyKey: source.idempotencyKey,
      operationId: source.idempotencyKey,
    });
  }
}
