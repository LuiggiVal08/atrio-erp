import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  CompleteReceiveOrderDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  PayPurchaseInvoiceDto,
  ReceiveOrderDto,
  UpdatePurchaseOrderStatusDto,
} from '../../../src/modules/purchasing/infrastructure/dto/purchasing.dto';

const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';
const operationId = 'f47a322a-e15a-41c9-bab4-688774d9aa65';
const baseOrder = { vendorId: 'v1', subtotal: 0, taxAmount: 0, total: 0, currency: 'VES' };
const line = { productId, warehouseId, quantity: 2, unitCost: 10 };
const dispatchGuide = {
  type: 'guide',
  number: 'G-001',
  country: 'VE',
  issuedAt: '2026-01-15T00:00:00.000Z',
  note: 'Entrega parcial',
};

async function validateOrder(lines: unknown) {
  return validate(plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, lines }));
}

describe('CreatePurchaseOrderDto lines', () => {
  it('accepts omitted and valid lines', async () => {
    const dto = plainToInstance(CreatePurchaseOrderDto, baseOrder);
    expect(await validate(dto)).toHaveLength(0);
    expect(await validateOrder([{ ...line, taxRate: 100, description: 'Line' }])).toHaveLength(0);
  });

  it('rejects an empty lines array', async () => {
    const errors = await validateOrder([]);
    expect(errors.map((error) => error.property)).toContain('lines');
  });

  it('accepts UoM, note and line taxes', async () => {
    const errors = await validateOrder([
      {
        ...line,
        unitOfMeasure: 'm',
        note: 'Cut to size',
        taxes: [{ taxType: 'IVA_DEBIT', percentage: 16, isWithholding: false, base: 'LINE' }],
      },
    ]);
    expect(errors).toHaveLength(0);
  });

  it.each([
    ['percentage', { taxes: [{ taxType: 'IVA_DEBIT', percentage: 101 }] }],
    ['taxType', { taxes: [{ taxType: 'UNKNOWN', percentage: 16 }] }],
  ])('rejects an invalid line tax %s', async (_property, override) => {
    const errors = await validateOrder([{ ...line, ...override }]);
    expect(JSON.stringify(errors)).toContain('taxes');
  });

  it.each([
    ['productId', { productId: 'not-a-uuid' }],
    ['quantity', { quantity: 1.00001 }],
    ['quantity', { quantity: -1 }],
    ['unitCost', { unitCost: -1 }],
    ['taxRate', { taxRate: 101 }],
    ['taxRate', { taxRate: -1 }],
    ['discountRate', { discountRate: 101 }],
  ])('rejects an invalid %s', async (property, override) => {
    const errors = await validateOrder([{ ...line, ...override }]);
    expect(errors[0].children?.[0].children?.map((child) => child.property)).toContain(property);
  });
});

describe('purchase order header DTOs', () => {
  it.each(['ved', 'VE', 'VES1', 'VE$'])('rejects invalid currency %s', async (currency) => {
    const errors = await validate(
      plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, currency }),
    );
    expect(errors.map((error) => error.property)).toContain('currency');
  });

  it.each(['MXN', 'ARS', 'CLP'])('accepts non-Venezuelan ISO currency %s', async (currency) => {
    const errors = await validate(
      plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, currency }),
    );
    expect(errors).toHaveLength(0);
  });

  it.each(['unknown', 'PENDING', ''])('rejects invalid status %s', async (status) => {
    const errors = await validate(plainToInstance(UpdatePurchaseOrderStatusDto, { status }));
    expect(errors.map((error) => error.property)).toContain('status');
  });

  it.each(['draft', 'issued', 'approved', 'received', 'invoiced', 'closed'])(
    'accepts canonical status %s',
    async (status) => {
      const errors = await validate(plainToInstance(UpdatePurchaseOrderStatusDto, { status }));
      expect(errors).toHaveLength(0);
    },
  );

  it.each([0, -1, 40.1234567])('rejects invalid manualRate %s', async (manualRate) => {
    const errors = await validate(
      plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, manualRate }),
    );
    expect(errors.map((error) => error.property)).toContain('manualRate');
  });

  it('accepts a documented manual rate', async () => {
    const errors = await validate(
      plainToInstance(CreatePurchaseOrderDto, {
        ...baseOrder,
        currency: 'USD',
        manualRate: 41.25,
        rateReason: 'Tasa contratada',
      }),
    );
    expect(errors).toHaveLength(0);
  });
});

describe('purchase receipt dispatch guide DTOs', () => {
  it('accepts a dispatch guide on receipts and completion', async () => {
    const receiptErrors = await validate(
      plainToInstance(ReceiveOrderDto, {
        operationId,
        lines: [{ lineId: productId, quantity: 1 }],
        dispatchGuide,
      }),
    );
    const completionErrors = await validate(
      plainToInstance(CompleteReceiveOrderDto, { operationId, dispatchGuide }),
    );
    expect(receiptErrors).toHaveLength(0);
    expect(completionErrors).toHaveLength(0);
  });

  it.each([
    ['type', { type: 'UNKNOWN' }],
    ['number', { number: '' }],
    ['country', { country: 've' }],
    ['issuedAt', { issuedAt: 'not-a-date' }],
  ])('rejects an invalid dispatch guide %s', async (property, override) => {
    const errors = await validate(
      plainToInstance(ReceiveOrderDto, {
        operationId,
        lines: [{ lineId: productId, quantity: 1 }],
        dispatchGuide: { ...dispatchGuide, ...override },
      }),
    );
    expect(JSON.stringify(errors)).toContain('dispatchGuide');
    expect(JSON.stringify(errors)).toContain(property);
  });
});

describe('purchase receipt lot and serial references', () => {
  it('accepts supplier references containing spaces, underscores and separators', async () => {
    const errors = await validate(
      plainToInstance(ReceiveOrderDto, {
        operationId,
        lines: [
          {
            lineId: productId,
            quantity: 1,
            lotNumber: 'LOTE 2026-05 A',
            serialNumber: 'SN 001_A/B',
            expirationDate: '2027-06-30',
          },
        ],
        dispatchGuide: { ...dispatchGuide, number: 'GUIA 001/A' },
      }),
    );
    expect(errors).toHaveLength(0);
  });

  it('rejects references with unsupported characters', async () => {
    const errors = await validate(
      plainToInstance(ReceiveOrderDto, {
        operationId,
        lines: [{ lineId: productId, quantity: 1, lotNumber: 'LOTE <1>' }],
      }),
    );
    expect(JSON.stringify(errors)).toContain('lotNumber');
  });
});

describe('pay purchase invoice DTO', () => {
  const basePayment = {
    cashRegisterId: operationId,
    amount: 10,
    currency: 'VES',
    paymentReference: 'PAGO-1',
  };

  it.each(['cash', 'card', 'transfer', 'mobile_payment', 'digital', 'point', 'other'])(
    'accepts paymentMethod %s',
    async (paymentMethod) => {
      const errors = await validate(
        plainToInstance(PayPurchaseInvoiceDto, {
          ...basePayment,
          paymentMethod,
        }),
      );
      expect(errors).toHaveLength(0);
    },
  );

  it.each([undefined, '', 'UNKNOWN'])('rejects invalid paymentMethod %s', async (paymentMethod) => {
    const errors = await validate(
      plainToInstance(PayPurchaseInvoiceDto, {
        ...basePayment,
        ...(paymentMethod === undefined ? {} : { paymentMethod }),
      }),
    );
    expect(errors.map((error) => error.property)).toContain('paymentMethod');
  });

  it('accepts a bank account instead of a cash register', async () => {
    const errors = await validate(
      plainToInstance(PayPurchaseInvoiceDto, {
        ...basePayment,
        cashRegisterId: undefined,
        bankAccountId: operationId,
        paymentMethod: 'transfer',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects an invalid bank account id', async () => {
    const errors = await validate(
      plainToInstance(PayPurchaseInvoiceDto, {
        ...basePayment,
        bankAccountId: 'not-a-uuid',
        paymentMethod: 'transfer',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('bankAccountId');
  });
});

describe('create purchase invoice DTO', () => {
  const baseInvoice = {
    purchaseOrderId: operationId,
    invoiceNumber: 'FAC-001',
    issueDate: '2026-11-19',
    currency: 'VES',
    subtotal: 100,
    taxAmount: 16,
    total: 116,
  };

  it('accepts documentLineId, purchaseOrderLineId, or lineId on invoice lines', async () => {
    for (const lineRef of [
      { documentLineId: productId },
      { purchaseOrderLineId: productId },
      { lineId: productId },
      { documentLineId: warehouseId, purchaseOrderLineId: productId },
    ]) {
      const errors = await validate(
        plainToInstance(CreatePurchaseInvoiceDto, {
          ...baseInvoice,
          lines: [{ ...lineRef, quantity: 1, unitPrice: 100, lineTotal: 116 }],
        }),
      );
      expect(errors).toHaveLength(0);
    }
  });

  it('rejects an invoice line missing all line reference identifiers', async () => {
    const errors = await validate(
      plainToInstance(CreatePurchaseInvoiceDto, {
        ...baseInvoice,
        lines: [{ quantity: 1, unitPrice: 100, lineTotal: 116 }],
      }),
    );
    expect(errors.length).toBeGreaterThan(0);
  });
});
