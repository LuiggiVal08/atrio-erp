import { Switch } from '@heroui/react';
import { useId } from 'react';

import { FormField } from './form-field';
import type { FormControlBaseProps } from './types';

export function FormCheckbox({ form, name, label, disabled, id, className }: FormControlBaseProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <form.Field name={name}>
      {(field) => (
        <FormField errors={field.state.meta.errors} className={className}>
          <Switch
            id={inputId}
            isSelected={Boolean(field.state.value)}
            onChange={(isSelected) => field.handleChange(isSelected)}
            onBlur={field.handleBlur}
            isDisabled={disabled}
            className="py-2 text-sm text-text-secondary"
          >
            <Switch.Content className="flex cursor-pointer items-center gap-2">
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              {label ? <span>{label}</span> : null}
            </Switch.Content>
          </Switch>
        </FormField>
      )}
    </form.Field>
  );
}
