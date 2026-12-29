import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { InventoryModule } from '../../../src/modules/inventory/inventory.module';
import { PURCHASING_REPOSITORY } from '../../../src/modules/purchasing/domain/purchasing.repository.interface';
import { PurchasingModule } from '../../../src/modules/purchasing/purchasing.module';

describe('Purchasing repository contract', () => {
  it('registers exactly one purchasing repository provider and exports its token', () => {
    const providers = Reflect.getMetadata('providers', PurchasingModule) as Array<any>;
    const exported = Reflect.getMetadata('exports', PurchasingModule) as Array<any>;
    const matching = providers.filter(
      (provider) =>
        provider && typeof provider === 'object' && provider.provide === PURCHASING_REPOSITORY,
    );

    expect(matching).toHaveLength(1);
    expect(exported).toContain(PURCHASING_REPOSITORY);
    expect(
      providers.some((provider) => typeof provider === 'string' && provider.includes('V2')),
    ).toBe(false);
  });

  it('registers only the canonical purchasing controllers including PurchasingAiController', () => {
    const controllers = Reflect.getMetadata('controllers', PurchasingModule) as Array<any>;
    expect(controllers.map((controller) => controller.name).sort()).toEqual([
      'PriceListController',
      'PurchasingAiController',
      'PurchasingController',
      'SupplierProductPriceController',
    ]);
  });

  it('does not ship the removed V2 implementation files', () => {
    const srcRoot = resolve(__dirname, '../../../src/modules/purchasing');
    const removed = [
      'infrastructure/purchasing-v2.controller.ts',
      'infrastructure/prisma-purchasing-v2.repository.ts',
      'infrastructure/dto/purchasing-v2.dto.ts',
      'application/manage-purchasing.use-case.ts',
      'domain/purchasing-v2.repository.interface.ts',
    ];

    for (const file of removed) {
      expect(existsSync(resolve(srcRoot, file))).toBe(false);
    }
  });

  it('does not register the removed V2 receiving listener', () => {
    const providers = Reflect.getMetadata('providers', InventoryModule) as Array<any>;
    const providerNames = providers
      .filter((provider) => typeof provider === 'function')
      .map((provider) => provider.name);

    expect(providerNames).not.toContain('PurchasingEventHandler');
  });

  it('does not ship the removed V2 receiving listener file', () => {
    const listenerPath = resolve(
      __dirname,
      '../../../src/modules/inventory/application/purchasing-event-handler.ts',
    );

    expect(existsSync(listenerPath)).toBe(false);
  });
});
