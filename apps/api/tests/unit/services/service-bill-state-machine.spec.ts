import { serviceBillStateMachine } from '../../../src/modules/services/domain/service-bill-state-machine';

describe('serviceBillStateMachine', () => {
  it('allows registering and paying a bill', () => {
    expect(serviceBillStateMachine.canTransition('PENDING', 'PAID')).toBe(true);
    expect(() => serviceBillStateMachine.assertValidTransition('PENDING', 'PAID')).not.toThrow();
  });

  it('keeps the bill pending when a partial payment is recorded', () => {
    expect(serviceBillStateMachine.canTransition('PENDING', 'PENDING')).toBe(false);
    expect(serviceBillStateMachine.getValidTransitions('PENDING')).toEqual(['PAID']);
  });

  it('rejects transitions from a paid bill', () => {
    expect(serviceBillStateMachine.canTransition('PAID', 'PENDING')).toBe(false);
    expect(() => serviceBillStateMachine.assertValidTransition('PAID', 'PENDING')).toThrow();
  });
});
