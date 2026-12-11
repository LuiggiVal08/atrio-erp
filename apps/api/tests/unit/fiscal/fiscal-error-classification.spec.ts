import {
  classifyFiscalError,
  FiscalSubmissionError,
} from '@/modules/fiscal/domain/fiscal-error-classification';

describe('fiscal error classification', () => {
  it('classifies network/timeouts as TRANSIENT', () => {
    expect(classifyFiscalError(new Error('ETIMEDOUT')).kind).toBe('TRANSIENT');
    expect(classifyFiscalError(new Error('socket hang up')).kind).toBe('TRANSIENT');
  });

  it('classifies validation/business as DEFINITIVE', () => {
    expect(classifyFiscalError(new Error('NIT inválido')).kind).toBe('DEFINITIVE');
  });

  it('preserves explicit FiscalSubmissionError', () => {
    const err = new FiscalSubmissionError('down', 'TRANSIENT', 'DIAN_UNAVAILABLE');
    expect(classifyFiscalError(err)).toBe(err);
  });
});
