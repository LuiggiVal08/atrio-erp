import { HttpDianSoapClient } from '@/modules/fiscal/infrastructure/drivers/dian/dian-soap.client';

describe('HttpDianSoapClient', () => {
  it('sends SendBillSync SOAP envelope and parses ApplicationResponse', async () => {
    const appResponse = Buffer.from('<ApplicationResponse>OK</ApplicationResponse>').toString(
      'base64',
    );
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        `<Envelope><Body><SendBillSyncResponse><SendBillSyncResult><IsValid>true</IsValid><StatusCode>00</StatusCode><XmlBase64Bytes>${appResponse}</XmlBase64Bytes></SendBillSyncResult></SendBillSyncResponse></Body></Envelope>`,
    });
    const client = new HttpDianSoapClient(
      'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc',
      fetchMock as any,
    );

    const result = await client.sendBillSync({ fileName: 'fv001.zip', contentFileBase64: 'UEs=' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          SOAPAction: '"http://wcf.dian.colombia/IWcfDianCustomerServices/SendBillSync"',
        }),
      }),
    );
    expect(result.success).toBe(true);
    expect(result.statusCode).toBe('00');
    expect(result.applicationResponseXml).toContain(
      '<ApplicationResponse>OK</ApplicationResponse>',
    );
  });

  it('sends GetStatus and returns trackId/application response', async () => {
    const appResponse = Buffer.from('<ApplicationResponse>OK</ApplicationResponse>').toString(
      'base64',
    );
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        `<Envelope><Body><GetStatusResponse><GetStatusResult><IsValid>true</IsValid><StatusCode>00</StatusCode><XmlBase64Bytes>${appResponse}</XmlBase64Bytes></GetStatusResult></GetStatusResponse></Body></Envelope>`,
    });
    const client = new HttpDianSoapClient(
      'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc',
      fetchMock as any,
    );

    const result = await client.getStatus({ trackId: 'TRACK-1' });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          SOAPAction: '"http://wcf.dian.colombia/IWcfDianCustomerServices/GetStatus"',
        }),
      }),
    );
    expect(fetchMock.mock.calls[0][1].body).toContain('<wcf:trackId>TRACK-1</wcf:trackId>');
    expect(result.success).toBe(true);
    expect(result.applicationResponseXml).toContain('OK');
  });
});
