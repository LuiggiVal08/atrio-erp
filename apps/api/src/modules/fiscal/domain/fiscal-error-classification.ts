export type FiscalErrorKind = 'TRANSIENT' | 'DEFINITIVE';

export class FiscalSubmissionError extends Error {
  readonly kind: FiscalErrorKind;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    kind: FiscalErrorKind,
    code?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'FiscalSubmissionError';
    this.kind = kind;
    this.code = code;
    this.details = details;
  }
}

export function isTransientFiscalError(error: unknown): boolean {
  if (error instanceof FiscalSubmissionError) return error.kind === 'TRANSIENT';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return [
    'timeout',
    'timed out',
    'etimedout',
    'econnreset',
    'econnrefused',
    'enotfound',
    'eai_again',
    'network',
    'temporar',
    'unavailable',
    '503',
    '502',
    '504',
    '429',
    'socket hang up',
  ].some((p) => msg.includes(p));
}

export function classifyFiscalError(
  error: unknown,
  fallback: FiscalErrorKind = 'DEFINITIVE',
): FiscalSubmissionError {
  if (error instanceof FiscalSubmissionError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new FiscalSubmissionError(message, isTransientFiscalError(error) ? 'TRANSIENT' : fallback);
}
