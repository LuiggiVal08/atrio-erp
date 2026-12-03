import { FiscalStateMachine, FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

describe('FiscalStateMachine', () => {
  const machine = new FiscalStateMachine();

  it.each([
    [FiscalStatus.DRAFT, FiscalStatus.SIGNING],
    [FiscalStatus.SIGNING, FiscalStatus.SUBMITTED],
    [FiscalStatus.SIGNING, FiscalStatus.FAILED],
    [FiscalStatus.SUBMITTED, FiscalStatus.AUTHORIZED],
    [FiscalStatus.SUBMITTED, FiscalStatus.FAILED],
    [FiscalStatus.FAILED, FiscalStatus.SIGNING],
  ])('allows %s -> %s', (from, to) => {
    expect(machine.canTransition(from, to)).toBe(true);
    expect(() => machine.assertValidTransition(from, to)).not.toThrow();
  });

  it.each([
    [FiscalStatus.DRAFT, FiscalStatus.AUTHORIZED],
    [FiscalStatus.SIGNING, FiscalStatus.AUTHORIZED],
    [FiscalStatus.SUBMITTED, FiscalStatus.SIGNING],
    [FiscalStatus.AUTHORIZED, FiscalStatus.SIGNING],
    [FiscalStatus.FAILED, FiscalStatus.AUTHORIZED],
  ])('rejects %s -> %s', (from, to) => {
    expect(machine.canTransition(from, to)).toBe(false);
    expect(() => machine.assertValidTransition(from, to)).toThrow(/Invalid fiscal transition/);
  });

  it('does not expose terminal or contingency states in the first slice', () => {
    expect(Object.values(FiscalStatus)).toEqual([
      'DRAFT',
      'SIGNING',
      'SUBMITTED',
      'AUTHORIZED',
      'FAILED',
    ]);
  });
});
