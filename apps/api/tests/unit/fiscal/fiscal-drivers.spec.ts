import { createHash } from 'node:crypto';

import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';
import { CoDianFiscalDriver } from '@/modules/fiscal/infrastructure/drivers/co-dian.fiscal-driver';
import { VeFiscalPrinterDriver } from '@/modules/fiscal/infrastructure/drivers/ve-printer.fiscal-driver';

const payload = {
  schemaVersion: 1,
  documentNumber: 'INV-001',
} as CanonicalFiscalPayload;

const context = {
  fiscalDocumentId: 'fiscal-1',
  tenantId: 'tenant-1',
  documentId: 'document-1',
  attempt: 1,
  idempotencyKey: 'operation-1',
  canonicalHash: 'a'.repeat(64),
  payload,
};

describe('VeFiscalPrinterDriver', () => {
  it('returns the printer control number and stores the printer response as an artifact', async () => {
    const gateway = {
      print: jest.fn().mockResolvedValue({
        controlNumber: 'NC-0001',
        authorized: true,
        receipt: 'RECEIPT-TEXT',
      }),
    };
    const driver = new VeFiscalPrinterDriver('ve_imprenta', gateway);

    const result = await driver.submit(context);

    expect(driver.key).toBe('ve_imprenta');
    expect(result).toMatchObject({
      status: FiscalStatus.AUTHORIZED,
      controlNumber: 'NC-0001',
      metadata: { modality: 've_imprenta' },
    });
    expect(result.artifacts).toEqual([
      expect.objectContaining({
        kind: 'VE_PRINTER_RESPONSE',
        content: 'RECEIPT-TEXT',
        checksumSha256: createHash('sha256').update('RECEIPT-TEXT').digest('hex'),
      }),
    ]);
    expect(gateway.print).toHaveBeenCalledWith(payload, 'operation-1');
  });

  it('leaves the document SUBMITTED when the printer has not authorized it', async () => {
    const gateway = {
      print: jest.fn().mockResolvedValue({ controlNumber: 'NC-0002', authorized: false }),
    };
    const driver = new VeFiscalPrinterDriver('ve_maquina', gateway);

    await expect(driver.submit(context)).resolves.toMatchObject({
      status: FiscalStatus.SUBMITTED,
      controlNumber: 'NC-0002',
    });
  });

  it('returns fiscalNumber and VE_AGENT artifacts when the LAN gateway provides them', async () => {
    const request = JSON.stringify({ operationId: 'operation-1' });
    const response = JSON.stringify({ fiscalDocumentNumber: '00004512' });
    const gateway = {
      print: jest.fn().mockResolvedValue({
        controlNumber: '00-00004512',
        fiscalNumber: '00004512',
        authorized: true,
        metadata: { printerSerial: 'Z1B8099999', zReportNumber: '0142' },
        artifacts: [
          { kind: 'VE_AGENT_REQUEST', content: request },
          {
            kind: 'VE_AGENT_RESPONSE',
            content: response,
            metadata: {
              printerSerial: 'Z1B8099999',
              fiscalDocumentNumber: '00004512',
              controlNumber: '00-00004512',
              zReportNumber: '0142',
            },
          },
        ],
      }),
    };
    const driver = new VeFiscalPrinterDriver('ve_maquina', gateway);

    const result = await driver.submit(context);

    expect(result).toMatchObject({
      status: FiscalStatus.AUTHORIZED,
      fiscalNumber: '00004512',
      controlNumber: '00-00004512',
      metadata: {
        modality: 've_maquina',
        printerSerial: 'Z1B8099999',
        zReportNumber: '0142',
      },
    });
    expect(result.artifacts).toEqual([
      expect.objectContaining({ kind: 'VE_AGENT_REQUEST', content: request }),
      expect.objectContaining({ kind: 'VE_AGENT_RESPONSE', content: response }),
    ]);
  });
});

describe('CoDianFiscalDriver', () => {
  it('returns CUFE and QR payload and stores the DIAN response', async () => {
    const gateway = {
      submit: jest.fn().mockResolvedValue({
        accepted: true,
        cufe: 'CUFE-1',
        qrPayload: 'https://example.test/qr',
        xml: '<SignedInvoice/>',
        applicationResponseXml: '<ApplicationResponse/>',
      }),
    };
    const driver = new CoDianFiscalDriver(gateway);

    const result = await driver.submit(context);

    expect(result).toMatchObject({
      status: FiscalStatus.AUTHORIZED,
      cufe: 'CUFE-1',
      qrPayload: 'https://example.test/qr',
    });
    expect(result.artifacts).toEqual([
      expect.objectContaining({ kind: 'DIAN_SIGNED_XML', content: '<SignedInvoice/>' }),
      expect.objectContaining({
        kind: 'DIAN_APPLICATION_RESPONSE',
        content: '<ApplicationResponse/>',
      }),
    ]);
    expect(gateway.submit).toHaveBeenCalledWith(payload, 'operation-1');
  });

  it('throws when DIAN rejects the document so the use case records FAILED', async () => {
    const gateway = {
      submit: jest.fn().mockResolvedValue({ accepted: false, error: 'NIT inválido' }),
    };
    const driver = new CoDianFiscalDriver(gateway);

    await expect(driver.submit(context)).rejects.toThrow(/NIT inválido/);
  });
});
