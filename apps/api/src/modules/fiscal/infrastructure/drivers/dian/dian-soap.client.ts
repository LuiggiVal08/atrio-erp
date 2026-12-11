import type {
  DianSoapClient,
  DianSoapRequest,
  DianSoapResponse,
  DianStatusRequest,
} from './dian-soap-client.interface';
import {
  buildGetStatusEnvelope,
  buildSendBillSyncEnvelope,
  buildSendTestSetAsyncEnvelope,
  parseDianSoapResponse,
} from './dian-soap-envelope';

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export class HttpDianSoapClient implements DianSoapClient {
  constructor(
    private readonly endpointUrl: string,
    private readonly fetchFn: FetchFn = fetch,
  ) {}

  async sendBillSync(request: DianSoapRequest): Promise<DianSoapResponse> {
    return this.post(
      buildSendBillSyncEnvelope(request),
      'http://wcf.dian.colombia/IWcfDianCustomerServices/SendBillSync',
    );
  }

  async sendTestSetAsync(request: DianSoapRequest): Promise<DianSoapResponse> {
    return this.post(
      buildSendTestSetAsyncEnvelope(request),
      'http://wcf.dian.colombia/IWcfDianCustomerServices/SendTestSetAsync',
    );
  }

  async getStatus(request: DianStatusRequest): Promise<DianSoapResponse> {
    return this.post(
      buildGetStatusEnvelope(request.trackId),
      'http://wcf.dian.colombia/IWcfDianCustomerServices/GetStatus',
    );
  }

  private async post(body: string, soapAction: string): Promise<DianSoapResponse> {
    let response: Response;
    try {
      response = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: `"${soapAction}"`,
        },
        body,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        statusDescription: `TRANSIENT:${message}`,
        errors: [message],
        raw: { transient: true },
      };
    }
    const xml = await response.text();
    const parsed = parseDianSoapResponse(xml);
    const applicationResponseXml = parsed.xmlBase64Bytes
      ? Buffer.from(parsed.xmlBase64Bytes, 'base64').toString('utf8')
      : undefined;
    const transientHttp = response.status >= 500 || response.status === 429;
    const success = response.ok && parsed.isValid !== false && parsed.statusCode !== '99';
    return {
      success,
      ...parsed,
      applicationResponseXml,
      raw: { httpStatus: response.status, body: xml, transient: transientHttp },
      statusDescription:
        transientHttp && !success
          ? `TRANSIENT:${parsed.statusDescription ?? response.status}`
          : parsed.statusDescription,
    };
  }
}
