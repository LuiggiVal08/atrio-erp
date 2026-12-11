import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { FormField } from '@/shared/form/form-field';

afterEach(() => cleanup());

describe('FormField', () => {
  it('draws the label, required asterisk and linked error message with the error token', () => {
    render(
      <FormField label="Correo" htmlFor="correo" required errors={['El correo no es válido']}>
        <input id="correo" aria-describedby="correo-error" />
      </FormField>,
    );

    const input = screen.getByLabelText(/Correo/);
    const label = input.labels?.[0];
    expect(label?.querySelector('span')?.className).toContain('text-error');

    const error = screen.getByRole('alert');
    expect(error.id).toBe('correo-error');
    expect(error.className).toContain('text-error');
    expect(error.parentElement?.querySelector('label')).toBe(label);
  });
});
