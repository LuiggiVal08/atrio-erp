import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildAttachedDocumentXml(params: {
  payload: CanonicalFiscalPayload;
  signedXml: string;
  applicationResponseXml?: string;
  cufeOrCude: string;
}): string {
  const { payload, signedXml, applicationResponseXml, cufeOrCude } = params;
  const appResponseBlock = applicationResponseXml
    ? `\n    <cac:ExternalReference><cbc:Description>ApplicationResponse</cbc:Description><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/xml" encodingCode="UTF-8">${Buffer.from(applicationResponseXml, 'utf8').toString('base64')}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:ExternalReference>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<AttachedDocument xmlns="urn:oasis:names:specification:ubl:schema:xsd:AttachedDocument-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>${xmlEscape(payload.documentNumber)}</cbc:ID>
  <cbc:IssueDate>${payload.issuedAt.slice(0, 10)}</cbc:IssueDate>
  <cbc:DocumentType>Contenedor de Factura Electrónica</cbc:DocumentType>
  <cbc:ParentDocumentID>${xmlEscape(payload.documentNumber)}</cbc:ParentDocumentID>
  <cac:SenderParty><cac:PartyTaxScheme><cbc:CompanyID>${xmlEscape(payload.issuer.taxId)}</cbc:CompanyID></cac:PartyTaxScheme></cac:SenderParty>
  <cac:ReceiverParty><cac:PartyTaxScheme><cbc:CompanyID>${xmlEscape(payload.recipient.taxId)}</cbc:CompanyID></cac:PartyTaxScheme></cac:ReceiverParty>
  <cac:Attachment>
    <cac:ExternalReference>
      <cbc:Description>SignedDocument</cbc:Description>
      <cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/xml" encodingCode="UTF-8">${Buffer.from(signedXml, 'utf8').toString('base64')}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment>
    </cac:ExternalReference>${appResponseBlock}
  </cac:Attachment>
  <cac:ParentDocumentLineReference><cbc:LineID>1</cbc:LineID><cac:DocumentReference><cbc:ID>${xmlEscape(payload.documentNumber)}</cbc:ID><cbc:UUID>${xmlEscape(cufeOrCude)}</cbc:UUID></cac:DocumentReference></cac:ParentDocumentLineReference>
</AttachedDocument>`;
}
