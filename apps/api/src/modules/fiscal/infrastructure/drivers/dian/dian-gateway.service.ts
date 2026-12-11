import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';

import type { DianSubmissionResponse } from '../co-dian.fiscal-driver';
import { buildAttachedDocumentXml } from './dian-attached-document';
import { calculateDianCude } from './dian-cude';
import { calculateDianCufe } from './dian-cufe';
import type { DianSoapClient } from './dian-soap-client.interface';
import { HttpDianSoapClient } from './dian-soap.client';
import { buildDianInvoiceXml } from './dian-ubl-builder';
import { zipSingleFileToBase64 } from './dian-zip';
import type { DianConfig, DianSigner } from './dian.types';

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export class DianGatewayService {
  private readonly soapClient: DianSoapClient;

  constructor(
    private readonly config: DianConfig,
    private readonly signer: DianSigner,
    fetchFnOrClient: FetchFn | DianSoapClient = fetch,
  ) {
    this.soapClient =
      typeof fetchFnOrClient === 'function'
        ? new HttpDianSoapClient(this.config.endpointUrl, fetchFnOrClient)
        : fetchFnOrClient;
  }

  async getStatus(trackId: string): Promise<DianSubmissionResponse> {
    const response = await this.soapClient.getStatus({ trackId });
    if (!response.success) {
      const error =
        response.statusDescription ||
        response.statusMessage ||
        response.errors?.join('; ') ||
        'DIAN status rejected';
      const transient =
        response.raw?.transient === true ||
        String(error).startsWith('TRANSIENT:') ||
        !response.applicationResponseXml;
      return {
        accepted: false,
        pending: transient,
        trackId,
        applicationResponseXml: response.applicationResponseXml,
        error,
        raw: {
          ...(response.raw ?? { ...response }),
          errorKind: transient ? 'TRANSIENT' : 'DEFINITIVE',
        },
      };
    }
    return {
      accepted: true,
      trackId,
      applicationResponseXml: response.applicationResponseXml,
      raw: response.raw ?? { ...response },
    };
  }

  async submit(
    payload: CanonicalFiscalPayload,
    _idempotencyKey: string,
  ): Promise<DianSubmissionResponse> {
    const issueDate = payload.issuedAt.slice(0, 10);
    const issueTime = `${payload.issuedAt.slice(11, 19)}-00:00`;
    const supplierNit = payload.issuer.taxId.replace(/\D/g, '');
    const customerNit = payload.recipient.taxId.replace(/\D/g, '');

    const iva = payload.taxes
      .filter((t) => !t.isWithholding && (t.taxType.includes('IVA') || t.taxType === '01'))
      .reduce((sum, t) => sum + t.amount, 0);
    const inc = payload.taxes
      .filter((t) => !t.isWithholding && t.taxType === '04')
      .reduce((sum, t) => sum + t.amount, 0);
    const ica = payload.taxes
      .filter((t) => !t.isWithholding && t.taxType === '03')
      .reduce((sum, t) => sum + t.amount, 0);

    const isNote = payload.documentType === 'credit_note' || payload.documentType === 'debit_note';
    const fiscalId = isNote
      ? calculateDianCude({
          invoiceNumber: payload.documentNumber,
          issueDate,
          issueTime,
          lineExtensionAmount: payload.totals.subtotal.toFixed(2),
          taxCode1: '01',
          taxAmount1: iva.toFixed(2),
          taxCode2: '04',
          taxAmount2: inc.toFixed(2),
          taxCode3: '03',
          taxAmount3: ica.toFixed(2),
          payableAmount: payload.totals.grandTotal.toFixed(2),
          supplierNit,
          customerNit,
          pin: this.config.softwarePin ?? this.config.technicalKey,
          environment: this.config.profileExecutionId,
        })
      : calculateDianCufe({
          invoiceNumber: payload.documentNumber,
          issueDate,
          issueTime,
          lineExtensionAmount: payload.totals.subtotal.toFixed(2),
          taxCode1: '01',
          taxAmount1: iva.toFixed(2),
          taxCode2: '04',
          taxAmount2: inc.toFixed(2),
          taxCode3: '03',
          taxAmount3: ica.toFixed(2),
          payableAmount: payload.totals.grandTotal.toFixed(2),
          supplierNit,
          customerNit,
          technicalKey: this.config.technicalKey,
          environment: this.config.profileExecutionId,
        });

    const unsignedXml = buildDianInvoiceXml(payload, {
      cufe: isNote ? undefined : fiscalId,
      cude: isNote ? fiscalId : undefined,
      profileExecutionId: this.config.profileExecutionId,
      softwareId: this.config.softwareId,
      softwarePin: this.config.softwarePin,
      technicalKey: this.config.technicalKey,
      qrBaseUrl: this.config.qrBaseUrl,
    });

    const { signedXml } = await this.signer.signXml(unsignedXml);
    const qrPayload = `${this.config.qrBaseUrl}${fiscalId}`;
    const fileName = `${payload.documentNumber}.zip`;
    const contentFileBase64 = zipSingleFileToBase64(`${payload.documentNumber}.xml`, signedXml);

    const send = this.config.testSetId
      ? this.soapClient.sendTestSetAsync({
          fileName,
          contentFileBase64,
          testSetId: this.config.testSetId,
        })
      : this.soapClient.sendBillSync({ fileName, contentFileBase64 });
    const response = await send;
    const applicationResponseXml = response.applicationResponseXml;
    const attachedDocumentXml = buildAttachedDocumentXml({
      payload,
      signedXml,
      applicationResponseXml,
      cufeOrCude: fiscalId,
    });

    if (!response.success) {
      const error =
        response.statusDescription ||
        response.statusMessage ||
        response.errors?.join('; ') ||
        'DIAN rejected document';
      const transient = response.raw?.transient === true || String(error).startsWith('TRANSIENT:');
      return {
        accepted: false,
        pending:
          transient || (!!this.config.testSetId && !!response.trackId && !applicationResponseXml),
        cufe: isNote ? undefined : fiscalId,
        cude: isNote ? fiscalId : undefined,
        qrPayload,
        xml: signedXml,
        applicationResponseXml,
        attachedDocumentXml,
        trackId: response.trackId,
        error,
        raw: {
          ...(response.raw ?? { ...response }),
          errorKind: transient ? 'TRANSIENT' : 'DEFINITIVE',
        },
      };
    }

    return {
      accepted: true,
      pending: !!this.config.testSetId && !!response.trackId && !applicationResponseXml,
      cufe: isNote ? undefined : fiscalId,
      cude: isNote ? fiscalId : undefined,
      qrPayload,
      xml: signedXml,
      applicationResponseXml,
      attachedDocumentXml,
      trackId: response.trackId,
      raw: response.raw ?? { ...response },
    };
  }
}
