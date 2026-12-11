import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';

import { extractServerMessage } from '@/shared/form';

function httpError(data: unknown): AxiosError {
  const error = new AxiosError('Request failed with status code 400');
  (error as { response?: unknown }).response = { status: 400, data };
  return error;
}

describe('extractServerMessage', () => {
  it('returns a string message from an Axios response', () => {
    expect(extractServerMessage(httpError({ message: 'No se pudo guardar' }), 'fallback')).toBe(
      'No se pudo guardar',
    );
  });

  it('joins array messages from an Axios response', () => {
    expect(extractServerMessage(httpError({ message: ['Error A', 'Error B'] }), 'fallback')).toBe(
      'Error A · Error B',
    );
  });

  it('accepts plain error objects with a response payload', () => {
    expect(extractServerMessage({ response: { data: { message: 'Conflicto' } } }, 'fallback')).toBe(
      'Conflicto',
    );
  });

  it('returns the fallback when the server sent no usable message', () => {
    const errors: unknown[] = [
      null,
      undefined,
      httpError({}),
      httpError({ message: '' }),
      httpError({ message: [] }),
      httpError({ message: [1, null] }),
    ];
    for (const error of errors) {
      expect(extractServerMessage(error, 'fallback')).toBe('fallback');
    }
  });
});
