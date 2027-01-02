export enum FiscalStatus {
  DRAFT = 'DRAFT',
  SIGNING = 'SIGNING',
  SUBMITTED = 'SUBMITTED',
  AUTHORIZED = 'AUTHORIZED',
  FAILED = 'FAILED',
  REJECTED = 'REJECTED',
  VOIDED = 'VOIDED',
  NOT_REQUIRED = 'NOT_REQUIRED',
}

export interface FiscalTransition {
  from: FiscalStatus;
  to: FiscalStatus;
}

export const FISCAL_TRANSITIONS: FiscalTransition[] = [
  { from: FiscalStatus.DRAFT, to: FiscalStatus.SIGNING },
  { from: FiscalStatus.DRAFT, to: FiscalStatus.NOT_REQUIRED },
  { from: FiscalStatus.DRAFT, to: FiscalStatus.FAILED },
  { from: FiscalStatus.SIGNING, to: FiscalStatus.SUBMITTED },
  { from: FiscalStatus.SIGNING, to: FiscalStatus.FAILED },
  { from: FiscalStatus.SUBMITTED, to: FiscalStatus.AUTHORIZED },
  { from: FiscalStatus.SUBMITTED, to: FiscalStatus.REJECTED },
  { from: FiscalStatus.SUBMITTED, to: FiscalStatus.FAILED },
  { from: FiscalStatus.AUTHORIZED, to: FiscalStatus.VOIDED },
  { from: FiscalStatus.REJECTED, to: FiscalStatus.DRAFT },
  { from: FiscalStatus.FAILED, to: FiscalStatus.DRAFT },
  { from: FiscalStatus.FAILED, to: FiscalStatus.SIGNING },
  { from: FiscalStatus.FAILED, to: FiscalStatus.SUBMITTED },
];

export class FiscalStateMachine {
  canTransition(from: FiscalStatus, to: FiscalStatus): boolean {
    return FISCAL_TRANSITIONS.some((t) => t.from === from && t.to === to);
  }

  getValidTransitions(from: FiscalStatus): FiscalStatus[] {
    return FISCAL_TRANSITIONS.filter((t) => t.from === from).map((t) => t.to);
  }

  assertValidTransition(from: FiscalStatus, to: FiscalStatus): void {
    if (!this.canTransition(from, to)) {
      throw new Error(
        `Invalid fiscal transition: ${from} → ${to}. Valid transitions from ${from}: [${this.getValidTransitions(from).join(', ')}]`,
      );
    }
  }
}
