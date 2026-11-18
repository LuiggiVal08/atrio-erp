import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePurchaseOrderDto } from '../../../src/modules/purchasing/infrastructure/dto/purchasing.dto';

const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';
const baseOrder = { vendorId: 'v1', subtotal: 0, taxAmount: 0, total: 0, currency: 'VED' };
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

  it.each([
    ['productId', { productId: 'not-a-uuid' }],
    ['quantity', { quantity: 1.00001 }],
    ['quantity', { quantity: -1 }],
    ['unitCost', { unitCost: -1 }],
    ['taxRate', { taxRate: 101 }],
  ])('rejects an invalid %s', async (property, override) => {
    const errors = await validateOrder([{ ...line, ...override }]);
    expect(errors[0].children?.[0].children?.map(child => child.property)).toContain(property);
  });
});
