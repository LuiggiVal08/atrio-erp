import { FiscalStateMachine, FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

describe('FiscalStateMachine', () => {
  const machine = new FiscalStateMachine();

  it.each([
    [FiscalStatus.DRAFT, FiscalStatus.SIGNING],
    [FiscalStatus.DRAFT, FiscalStatus.NOT_REQUIRED],
    [FiscalStatus.DRAFT, FiscalStatus.FAILED],
    [FiscalStatus.SIGNING, FiscalStatus.SUBMITTED],
    [FiscalStatus.SIGNING, FiscalStatus.FAILED],
    [FiscalStatus.SUBMITTED, FiscalStatus.AUTHORIZED],
    [FiscalStatus.SUBMITTED, FiscalStatus.REJECTED],
    [FiscalStatus.SUBMITTED, FiscalStatus.FAILED],
    [FiscalStatus.AUTHORIZED, FiscalStatus.VOIDED],
    [FiscalStatus.REJECTED, FiscalStatus.DRAFT],
    [FiscalStatus.FAILED, FiscalStatus.DRAFT],
    [FiscalStatus.FAILED, FiscalStatus.SIGNING],
    [FiscalStatus.FAILED, FiscalStatus.SUBMITTED],
  ])('allows %s -> %s', (from, to) => {
    expect(machine.canTransition(from, to)).toBe(true);
    expect(() => machine.assertValidTransition(from, to)).not.toThrow();
  });

  it.each([
    [FiscalStatus.DRAFT, FiscalStatus.AUTHORIZED],
    [FiscalStatus.DRAFT, FiscalStatus.REJECTED],
    [FiscalStatus.DRAFT, FiscalStatus.VOIDED],
    [FiscalStatus.SIGNING, FiscalStatus.AUTHORIZED],
    [FiscalStatus.SUBMITTED, FiscalStatus.SIGNING],
    [FiscalStatus.AUTHORIZED, FiscalStatus.SIGNING],
    [FiscalStatus.FAILED, FiscalStatus.AUTHORIZED],
    [FiscalStatus.REJECTED, FiscalStatus.SIGNING],
    [FiscalStatus.REJECTED, FiscalStatus.AUTHORIZED],
    [FiscalStatus.VOIDED, FiscalStatus.DRAFT],
    [FiscalStatus.VOIDED, FiscalStatus.SIGNING],
    [FiscalStatus.NOT_REQUIRED, FiscalStatus.DRAFT],
    [FiscalStatus.NOT_REQUIRED, FiscalStatus.SIGNING],
    [FiscalStatus.NOT_REQUIRED, FiscalStatus.AUTHORIZED],
  ])('rejects %s -> %s', (from, to) => {
    expect(machine.canTransition(from, to)).toBe(false);
    expect(() => machine.assertValidTransition(from, to)).toThrow(/Invalid fiscal transition/);
  });

  it('getValidTransitions returns correct transitions for each state', () => {
    expect(machine.getValidTransitions(FiscalStatus.DRAFT)).toEqual([
      FiscalStatus.SIGNING,
      FiscalStatus.NOT_REQUIRED,
      FiscalStatus.FAILED,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.SIGNING)).toEqual([
      FiscalStatus.SUBMITTED,
      FiscalStatus.FAILED,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.SUBMITTED)).toEqual([
      FiscalStatus.AUTHORIZED,
      FiscalStatus.REJECTED,
      FiscalStatus.FAILED,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.AUTHORIZED)).toEqual([
      FiscalStatus.VOIDED,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.REJECTED)).toEqual([
      FiscalStatus.DRAFT,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.FAILED)).toEqual([
      FiscalStatus.DRAFT,
      FiscalStatus.SIGNING,
      FiscalStatus.SUBMITTED,
    ]);
    expect(machine.getValidTransitions(FiscalStatus.VOIDED)).toEqual([]);
    expect(machine.getValidTransitions(FiscalStatus.NOT_REQUIRED)).toEqual([]);
  });

  it('terminal states have no valid transitions', () => {
    expect(machine.canTransition(FiscalStatus.VOIDED, FiscalStatus.DRAFT)).toBe(false);
    expect(machine.canTransition(FiscalStatus.VOIDED, FiscalStatus.SIGNING)).toBe(false);
    expect(machine.canTransition(FiscalStatus.NOT_REQUIRED, FiscalStatus.DRAFT)).toBe(false);
    expect(machine.canTransition(FiscalStatus.NOT_REQUIRED, FiscalStatus.SIGNING)).toBe(false);
  });

  it('FAILED can retry to DRAFT, SIGNING, or SUBMITTED', () => {
    expect(machine.canTransition(FiscalStatus.FAILED, FiscalStatus.DRAFT)).toBe(true);
    expect(machine.canTransition(FiscalStatus.FAILED, FiscalStatus.SIGNING)).toBe(true);
    expect(machine.canTransition(FiscalStatus.FAILED, FiscalStatus.SUBMITTED)).toBe(true);
  });

  it('exposes all FiscalStatus enum values', () => {
    expect(Object.values(FiscalStatus)).toEqual([
      'DRAFT',
      'SIGNING',
      'SUBMITTED',
      'AUTHORIZED',
      'FAILED',
      'REJECTED',
      'VOIDED',
      'NOT_REQUIRED',
    ]);
  });
});