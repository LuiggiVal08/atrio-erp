export const CASH_SESSION_STATUS = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
} as const;

export type CashSessionStatus = (typeof CASH_SESSION_STATUS)[keyof typeof CASH_SESSION_STATUS];

export const CASH_MOVEMENT_TYPES = [
  'DROP',
  'WITHDRAWAL',
  'TOP_UP',
  'DEPOSIT',
  'PETTY_CASH_EXPENSE',
] as const;

export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];

export const CASH_MOVEMENT_DIRECTION: Record<CashMovementType, 'in' | 'out'> = {
  DROP: 'out',
  WITHDRAWAL: 'out',
  TOP_UP: 'in',
  DEPOSIT: 'in',
  PETTY_CASH_EXPENSE: 'out',
};

export const COUNT_TYPES = ['OPENING', 'CLOSING'] as const;
export type CountType = (typeof COUNT_TYPES)[number];

export function toStoredSessionStatus(status: CashSessionStatus): 'open' | 'closed' {
  return status === CASH_SESSION_STATUS.OPEN ? 'open' : 'closed';
}

export function fromStoredSessionStatus(status: string): CashSessionStatus {
  return status === 'open' ? CASH_SESSION_STATUS.OPEN : CASH_SESSION_STATUS.CLOSED;
}
