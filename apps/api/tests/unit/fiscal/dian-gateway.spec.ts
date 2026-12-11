import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import { DianGatewayService } from '@/modules/fiscal/infrastructure/drivers/dian/dian-gateway.service';
import type { DianSoapClient } from '@/modules/fiscal/infrastructure/drivers/dian/dian-soap-client.interface';

const payload = {
  schemaVersion: 1,
  tenantId: 'tenant-1',
  documentId: 'doc-1',
  documentNumber: 'SETP990000001',
  documentType: 'sales_invoice',
  issuedAt: '2026-11-30T13:50:00.000Z',
  branchId: null,
  issuer: { countryCode: 'CO', taxId: '900123456', legalName: 'Emisor SAS' },
  recipient: {
    taxId: '800987654',
    identificationType: 'NIT_CO',
    legalName: 'Cliente SAS',
    contributorType: null,
  },
  currency: 'COP',
  exchangeRate: null,
  currencyDecimals: 0,
  lines: [
    {
      lineNumber: 1,
      description: 'Servicio',
      quantity: 1,
      unitPrice: 100,
      taxRate: 19,
      discountAmount: 0,
      taxAmount: 19,
      lineTotal: 119,
      taxLiability: 'GRAVADO',
    },
  ],
  taxes: [{ taxType: 'IVA_DEBIT', baseAmount: 100, rate: 19, amount: 19, isWithholding: false }],
  totals: {
    subtotal: 100,
    exemptTotal: 0,
    nonTaxableTotal: 0,
    taxTotal: 19,
    transactionTaxTotal: 0,
    grandTotal: 119,
  },
  previousDocument: null,
  idempotencyKey: 'op-1',
} as CanonicalFiscalPayload;

describe('DianGatewayService', () => {
  it('builds CUFE, signs XML, zips it and submits through SOAP client', async () => {
    const soapClient: DianSoapClient = {
      sendBillSync: jest.fn().mockResolvedValue({
        success: true,
        statusCode: '00',
        applicationResponseXml: '<ApplicationResponse>OK</ApplicationResponse>',
        raw: { statusCode: '00' },
      }),
      sendTestSetAsync: jest.fn(),
      getStatus: jest.fn(),
    };
    const signer = {
      signXml: jest.fn(async (xml: string) => ({
        signedXml: xml.replace('</Invoice>', '<ds:Signature/></Invoice>'),
      })),
    };
    const gateway = new DianGatewayService(
      {
        technicalKey: 'TEST_TECHNICAL_KEY',
        profileExecutionId: '2',
        qrBaseUrl: 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=',
        endpointUrl: 'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc',
      },
      signer,
      soapClient,
    );

    const result = await gateway.submit(payload, 'idem-1');

    expect(signer.signXml).toHaveBeenCalled();
    expect(soapClient.sendBillSync).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'SETP990000001.zip',
        contentFileBase64: expect.any(String),
      }),
    );
    expect(result.accepted).toBe(true);
    expect(result.cufe).toMatch(/^[a-f0-9]{96}$/);
    expect(result.qrPayload).toContain(result.cufe);
    expect(result.xml).toContain('<ds:Signature/>');
    expect(result.applicationResponseXml).toContain(
      '<ApplicationResponse>OK</ApplicationResponse>',
    );
  });

  it('returns rejected response on DIAN business rejection', async () => {
    const soapClient: DianSoapClient = {
      sendBillSync: jest.fn().mockResolvedValue({
        success: false,
        statusCode: '99',
        statusDescription: 'Regla: NIT inválido',
        applicationResponseXml: '<ApplicationResponse>RECHAZADO</ApplicationResponse>',
      }),
      sendTestSetAsync: jest.fn(),
      getStatus: jest.fn(),
    };
    const gateway = new DianGatewayService(
      {
        technicalKey: 'K',
        profileExecutionId: '2',
        qrBaseUrl: 'https://q/',
        endpointUrl: 'https://dian.test',
      },
      { signXml: async (xml: string) => ({ signedXml: xml }) },
      soapClient,
    );

    const result = await gateway.submit(payload, 'idem-1');
    expect(result.accepted).toBe(false);
    expect(result.error).toContain('NIT inválido');
    expect(result.applicationResponseXml).toContain('RECHAZADO');
    expect(result.raw?.errorKind).toBe('DEFINITIVE');
  });
});
