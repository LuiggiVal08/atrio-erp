import type { DianSoapRequest } from './dian-soap-client.interface';

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSendBillSyncEnvelope(req: DianSoapRequest): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wcf="http://wcf.dian.colombia">
  <soap:Body>
    <wcf:SendBillSync>
      <wcf:fileName>${xmlEscape(req.fileName)}</wcf:fileName>
      <wcf:contentFile>${req.contentFileBase64}</wcf:contentFile>
    </wcf:SendBillSync>
  </soap:Body>
</soap:Envelope>`;
}

export function buildSendTestSetAsyncEnvelope(req: DianSoapRequest): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wcf="http://wcf.dian.colombia">
  <soap:Body>
    <wcf:SendTestSetAsync>
      <wcf:fileName>${xmlEscape(req.fileName)}</wcf:fileName>
      <wcf:contentFile>${req.contentFileBase64}</wcf:contentFile>
      <wcf:testSetId>${xmlEscape(req.testSetId ?? '')}</wcf:testSetId>
    </wcf:SendTestSetAsync>
  </soap:Body>
</soap:Envelope>`;
}

export function buildGetStatusEnvelope(trackId: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wcf="http://wcf.dian.colombia">
  <soap:Body>
    <wcf:GetStatus>
      <wcf:trackId>${xmlEscape(trackId)}</wcf:trackId>
    </wcf:GetStatus>
  </soap:Body>
</soap:Envelope>`;
}

export function extractXmlTag(xml: string, tag: string): string | undefined {
  const m = xml.match(
    new RegExp(`<(?:(?:\\w+):)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:(?:\\w+):)?${tag}>`),
  );
  return m?.[1];
}

export function parseDianSoapResponse(xml: string): {
  statusCode?: string;
  statusDescription?: string;
  statusMessage?: string;
  isValid?: boolean;
  xmlBase64Bytes?: string;
  trackId?: string;
  errors?: string[];
} {
  const statusCode = extractXmlTag(xml, 'StatusCode');
  const statusDescription = extractXmlTag(xml, 'StatusDescription');
  const statusMessage = extractXmlTag(xml, 'StatusMessage');
  const xmlBase64Bytes = extractXmlTag(xml, 'XmlBase64Bytes');
  const trackId = extractXmlTag(xml, 'ZipKey') ?? extractXmlTag(xml, 'TrackId');
  const isValidRaw = extractXmlTag(xml, 'IsValid');
  const errors = Array.from(
    xml.matchAll(/<(?:(?:\w+):)?String>([\s\S]*?)<\/(?:(?:\w+):)?String>/g),
  ).map((m) => m[1]);
  return {
    statusCode,
    statusDescription,
    statusMessage,
    xmlBase64Bytes,
    trackId,
    isValid: isValidRaw === undefined ? undefined : isValidRaw.toLowerCase() === 'true',
    errors: errors.length ? errors : undefined,
  };
}
