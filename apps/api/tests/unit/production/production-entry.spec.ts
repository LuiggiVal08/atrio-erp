import { BadRequestException } from '@nestjs/common';

import { productionEntryStateMachine } from '../../../src/modules/production/domain/production-entry-state-machine';
import { ProductionEntry } from '../../../src/modules/production/domain/production-entry.entity';
import {
  ProductionEntryKind,
  calculateOutputUnitCost,
} from '../../../src/modules/production/domain/production-entry.entity';

const makeEntry = (overrides: Record<string, unknown> = {}) =>
  new ProductionEntry({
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
    expect(() =>
      makeEntry({
        lines: [{ id: 'line-1', productId: 'product-1', quantity: 0, unitCost: 0 }],
      }),
    ).toThrow('positive');
  });

  it('supports shrinkage entries with a reason and cost estimate source', () => {
    const entry = makeEntry({
      kind: ProductionEntryKind.SHRINKAGE,
      reasonNote: 'Evaporación',
      lines: [
        {
          id: 'line-1',
          productId: 'product-1',
          quantity: 1,
          unitCost: 5,
          costEstimateSource: 'MANUAL_ESTIMATE',
          approvedByUserId: 'user-1',
        },
      ],
    });
    expect(entry.kind).toBe('SHRINKAGE');
    expect(entry.props.reasonNote).toBe('Evaporación');
    expect(entry.lines[0].costEstimateSource).toBe('MANUAL_ESTIMATE');
  });

  it('calculates output unit cost from consumed inputs, never averaging unit prices', () => {
    const cost = calculateOutputUnitCost(
      [
        { quantity: 2, unitCost: 10 },
        { quantity: 1, unitCost: 4 },
      ],
      3,
    );
    expect(cost).toBe(8);
  });
});
