import 'reflect-metadata';
import { PurchasingController } from '../../../src/modules/purchasing/infrastructure/purchasing.controller';
import { PurchasingModule } from '../../../src/modules/purchasing/purchasing.module';
import { PurchaseInvoiceService } from '../../../src/modules/purchasing/application/purchase-invoice.service';
import { ThreeWayMatchService } from '../../../src/modules/purchasing/application/three-way-match.service';

describe('Purchase invoice API contract', () => {
  it('registers the purchase invoice application services', () => {
    const providers = Reflect.getMetadata('providers', PurchasingModule) as Array<any>;
    expect(providers).toContain(PurchaseInvoiceService);
    expect(providers).toContain(ThreeWayMatchService);
  });

  it('exposes the purchase invoice lifecycle routes', () => {
    expect(Reflect.getMetadata('path', PurchasingController.prototype.createInvoice)).toBe(
      'invoices',
    );
    expect(Reflect.getMetadata('path', PurchasingController.prototype.approveInvoice)).toBe(
      'invoices/:id/approve',
    );
    expect(Reflect.getMetadata('path', PurchasingController.prototype.payInvoice)).toBe(
      'invoices/:id/payments',
    );
    expect(Reflect.getMetadata('path', PurchasingController.prototype.closeInvoice)).toBe(
      'invoices/:id/close',
    );
  });
});
