import type { ReactNode } from 'react';
import { FieldLabel } from '@/shared/ui/FieldLabel';
import { fieldErrorMessages } from './errors';

interface FormFieldProps {
  label?: string;
  description?: string;
  required?: boolean;
  htmlFor?: string;
  errorId?: string;
  errors?: unknown[];
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  description,
  required,
  htmlFor,
  errorId,
  errors,
  className = '',
  children,
}: FormFieldProps) {
  const messages = fieldErrorMessages(errors);
  const resolvedErrorId = errorId ?? (htmlFor && messages.length > 0 ? `${htmlFor}-error` : undefined);

  return (
    <div className={className}>
      {label && (
        <FieldLabel
          label={label}
          description={description}
          required={required}
          htmlFor={htmlFor}
        />
      )}
      {children}
      {messages.length > 0 && (
        <p id={resolvedErrorId} role="alert" className="mt-1 text-xs text-error">
          {messages.join(' · ')}
        </p>
      )}
    </div>
  );
}
