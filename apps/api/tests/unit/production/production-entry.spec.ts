import { BadRequestException } from '@nestjs/common';
import { ProductionEntry } from '../../../src/modules/production/domain/production-entry.entity';
import { ProductionEntryKind } from '../../../src/modules/production/domain/production-entry.entity';
import { productionEntryStateMachine } from '../../../src/modules/production/domain/production-entry-state-machine';

const makeEntry = (overrides: Record<string, unknown> = {}) => new ProductionEntry({
  id: 'entry-1',
  tenantId: 'tenant-1',
  warehouseId: 'warehouse-1',
  kind: ProductionEntryKind.CONSUMPTION,
  status: 'DRAFT',
  notes: null,
  operationKey: null,
  lines: [{ id: 'line-1', productId: 'product-1', quantity: 2, unitCost: 5 }],
  ...overrides,
});

describe('ProductionEntry', () => {
  it('allows draft to be posted or cancelled but makes both terminal', () => {
    expect(productionEntryStateMachine.canTransition('DRAFT', 'POSTED')).toBe(true);
    expect(productionEntryStateMachine.canTransition('DRAFT', 'CANCELLED')).toBe(true);
    expect(productionEntryStateMachine.canTransition('POSTED', 'CANCELLED')).toBe(false);
    expect(productionEntryStateMachine.canTransition('CANCELLED', 'POSTED')).toBe(false);
  });

  it('asserts valid transitions against the aggregate status', () => {
    expect(() => makeEntry().assertCanPost()).not.toThrow();
    expect(() => makeEntry({ status: 'POSTED' }).assertCanPost()).toThrow();
    expect(() => makeEntry({ status: 'CANCELLED' }).assertCanCancel()).toThrow();
  });

  it('rejects empty lines and non-positive quantities', () => {
    expect(() => makeEntry({ lines: [] })).toThrow(BadRequestException);
    expect(() => makeEntry({
      lines: [{ id: 'line-1', productId: 'product-1', quantity: 0, unitCost: 0 }],
    })).toThrow('positive');
  });
});
