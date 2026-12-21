import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';

import { extractXmlTag } from '@/modules/fiscal/infrastructure/drivers/dian/dian-soap-envelope';

export interface DianSoapStubOptions {
  accepted?: boolean;
  statusCode?: string;
  statusDescription?: string;
  applicationResponseXml?: string;
  delayMs?: number;
  failHttpStatus?: number;
  asyncTrackId?: string;
  statusAccepted?: boolean;
  statusApplicationResponseXml?: string;
}

export async function startDianSoapStub(options: DianSoapStubOptions = {}) {
  const requests: Array<{
    soapAction?: string;
    body: string;
    fileName?: string;
    trackId?: string;
  }> = [];
  let statusChecks = 0;
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void handleDianSoapRequest(req, res);
  });

  async function handleDianSoapRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString('utf8');
    const soapAction = req.headers.soapaction?.toString();
    const trackId = extractXmlTag(body, 'trackId');
    requests.push({ soapAction, body, fileName: extractXmlTag(body, 'fileName'), trackId });
    if (options.delayMs) await new Promise((r) => setTimeout(r, options.delayMs));
    if (options.failHttpStatus) {
      res.statusCode = options.failHttpStatus;
      res.end('upstream error');
      return;
    }

    if (soapAction?.includes('GetStatus')) {
      statusChecks += 1;
      const accepted = options.statusAccepted ?? true;
      const appResponse =
        options.statusApplicationResponseXml ??
        options.applicationResponseXml ??
        '<ApplicationResponse>OK</ApplicationResponse>';
      const xmlBase64Bytes = Buffer.from(appResponse, 'utf8').toString('base64');
      const envelope = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><GetStatusResponse xmlns="http://wcf.dian.colombia"><GetStatusResult><IsValid>${accepted ? 'true' : 'false'}</IsValid><StatusCode>${accepted ? '00' : '99'}</StatusCode><StatusDescription>${accepted ? 'Procesado Correctamente' : 'Rechazado'}</StatusDescription><XmlBase64Bytes>${xmlBase64Bytes}</XmlBase64Bytes></GetStatusResult></GetStatusResponse></s:Body></s:Envelope>`;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      res.end(envelope);
      return;
    }

    if (soapAction?.includes('SendTestSetAsync')) {
      const envelope = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><SendTestSetAsyncResponse xmlns="http://wcf.dian.colombia"><SendTestSetAsyncResult><ZipKey>${options.asyncTrackId ?? 'TRACK-1'}</ZipKey></SendTestSetAsyncResult></SendTestSetAsyncResponse></s:Body></s:Envelope>`;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      res.end(envelope);
      return;
    }

    const accepted = options.accepted ?? true;
    const appResponse =
      options.applicationResponseXml ?? '<ApplicationResponse>OK</ApplicationResponse>';
    const xmlBase64Bytes = Buffer.from(appResponse, 'utf8').toString('base64');
    const statusCode = options.statusCode ?? (accepted ? '00' : '99');
    const statusDescription =
      options.statusDescription ?? (accepted ? 'Procesado Correctamente' : 'Error de validación');
    const envelope = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <SendBillSyncResponse xmlns="http://wcf.dian.colombia">
      <SendBillSyncResult xmlns:i="http://www.w3.org/2001/XMLSchema-instance">
        <IsValid>${accepted ? 'true' : 'false'}</IsValid>
        <StatusCode>${statusCode}</StatusCode>
        <StatusDescription>${statusDescription}</StatusDescription>
        <XmlBase64Bytes>${xmlBase64Bytes}</XmlBase64Bytes>
      </SendBillSyncResult>
    </SendBillSyncResponse>
  </s:Body>
</s:Envelope>`;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    res.end(envelope);
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('stub address unavailable');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    get statusChecks() {
      return statusChecks;
    },
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}
