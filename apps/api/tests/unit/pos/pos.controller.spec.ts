import { PosController } from '../../../src/modules/pos/infrastructure/pos.controller';

describe('PosController.quickSale', () => {
  const user = { id: 'user-1', effectiveTenantId: 'tenant-1' };
  const dto: any = {
    cashRegisterId: 'register-1',
    subtotal: 15,
    taxAmount: 0,
    total: 15,
    currency: 'USD',
    changeCurrency: 'VES',
    paymentMethod: 'cash',
    paymentAllocations: [{ method: 'cash', amount: 20, currency: 'USD' }],
    items: [{ productId: 'product-1', quantity: 1, unitPrice: 15 }],
  };

  it('envía changeCurrency al servicio para permitir vuelto en otra moneda', async () => {
    const quickSaleService = { execute: jest.fn().mockResolvedValue({ id: 'doc-1' }) };
    const controller = new PosController({} as any, quickSaleService as any);

    await controller.quickSale(dto, user);

    expect(quickSaleService.execute).toHaveBeenCalledWith(
      expect.objectContaining({ changeCurrency: 'VES' }),
    );
  });
});
