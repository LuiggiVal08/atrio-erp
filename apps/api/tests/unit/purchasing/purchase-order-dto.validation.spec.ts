import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePurchaseOrderDto, UpdatePurchaseOrderStatusDto } from '../../../src/modules/purchasing/infrastructure/dto/purchasing.dto';

const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';
const baseOrder = { vendorId: 'v1', subtotal: 0, taxAmount: 0, total: 0, currency: 'VES' };
const line = { productId, warehouseId, quantity: 2, unitCost: 10 };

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
    expect(errors.map(error => error.property)).toContain('lines');
  });

  it('accepts UoM, note and line taxes', async () => {
    const errors = await validateOrder([{
      ...line,
      unitOfMeasure: 'm',
      note: 'Cut to size',
      taxes: [{ taxType: 'IVA_DEBIT', percentage: 16, isWithholding: false, base: 'LINE' }],
    }]);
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
    expect(errors[0].children?.[0].children?.map(child => child.property)).toContain(property);
  });
});

describe('purchase order header DTOs', () => {
  it.each(['ved', 'VE', 'VES1', 'VE$'])('rejects invalid currency %s', async (currency) => {
    const errors = await validate(plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, currency }));
    expect(errors.map(error => error.property)).toContain('currency');
  });

  it.each(['unknown', 'PENDING', ''])('rejects invalid status %s', async (status) => {
    const errors = await validate(plainToInstance(UpdatePurchaseOrderStatusDto, { status }));
    expect(errors.map(error => error.property)).toContain('status');
  });

  it.each(['draft', 'issued', 'approved', 'received', 'invoiced', 'closed'])('accepts canonical status %s', async (status) => {
    const errors = await validate(plainToInstance(UpdatePurchaseOrderStatusDto, { status }));
    expect(errors).toHaveLength(0);
  });

  it.each([0, -1, 40.1234567])('rejects invalid manualRate %s', async (manualRate) => {
    const errors = await validate(plainToInstance(CreatePurchaseOrderDto, { ...baseOrder, manualRate }));
    expect(errors.map(error => error.property)).toContain('manualRate');
  });

  it('accepts a documented manual rate', async () => {
    const errors = await validate(plainToInstance(CreatePurchaseOrderDto, {
      ...baseOrder,
      currency: 'USD',
      manualRate: 41.25,
      rateReason: 'Tasa contratada',
    }));
    expect(errors).toHaveLength(0);
  });
});
