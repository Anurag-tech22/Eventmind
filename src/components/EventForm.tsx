'use client';

import {
  useId,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  FIELD_ORDER,
  validateForm,
  type FieldName,
  type FormErrors,
  type FormValues,
} from '@/lib/form';
import { LIMITS, type EventInput } from '@/schemas/event';

const INITIAL_VALUES: FormValues = {
  eventType: 'Annual Day',
  date: '',
  budget: '200000',
  guests: '120',
};

function omitError(prev: FormErrors, target: FieldName): FormErrors {
  if (prev[target] === undefined) return prev;
  const next: FormErrors = {};
  for (const field of FIELD_ORDER) {
    if (field !== target && prev[field] !== undefined) next[field] = prev[field];
  }
  return next;
}

interface EventFormProps {
  readonly disabled: boolean;
  readonly onSubmit: (input: EventInput) => void;
  readonly onCancel?: () => void;
  readonly now?: () => Date;
}

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly error: string | undefined;
  readonly children: (describedBy: string) => ReactNode;
}

function Field({ id, label, hint, error, children }: FieldProps): ReactElement {
  const describedBy = `${id}-hint${error === undefined ? '' : ` ${id}-error`}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(describedBy)}
      <p id={`${id}-hint`} className="hint">
        {hint}
      </p>
      {error !== undefined && (
        <p id={`${id}-error`} className="error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Accessible event specification form with client-side validation and error focus management. */
export function EventForm({ disabled, onSubmit, onCancel, now }: EventFormProps): ReactElement {
  const baseId = useId();
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FormErrors>({});

  const idOf = (name: FieldName): string => `${baseId}-${name}`;
  const bind = (name: FieldName, describedBy: string) => ({
    id: idOf(name),
    name,
    value: values[name],
    'aria-describedby': describedBy,
    'aria-invalid': errors[name] !== undefined,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const nextValue = event.currentTarget.value;
      setValues((prev) => ({ ...prev, [name]: nextValue }));
      setErrors((prev) => omitError(prev, name));
    },
  });

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const current = now === undefined ? new Date() : now();
    const tzOffsetMinutes = now === undefined ? current.getTimezoneOffset() : 0;
    const result = validateForm(values, current, tzOffsetMinutes);
    setErrors(result.errors);
    if (result.input !== null) {
      onSubmit(result.input);
      return;
    }
    const first = FIELD_ORDER.find((name) => result.errors[name] !== undefined);
    if (first !== undefined) document.getElementById(idOf(first))?.focus();
  };

  const errorCount = Object.keys(errors).length;

  return (
    <form
      className="card grid"
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${baseId}-title`}
    >
      <h2 id={`${baseId}-title`} className="full">
        Event details
      </h2>
      {errorCount > 0 && (
        <p className="error full" role="alert">
          Please fix {errorCount} {errorCount === 1 ? 'field' : 'fields'} below before planning.
        </p>
      )}
      <Field
        id={idOf('eventType')}
        label="Event type"
        hint="For example: Wedding, Hackathon"
        error={errors.eventType}
      >
        {(describedBy) => (
          <input
            type="text"
            autoComplete="off"
            required
            maxLength={60}
            {...bind('eventType', describedBy)}
          />
        )}
      </Field>
      <Field id={idOf('date')} label="Event date" hint="Today or later" error={errors.date}>
        {(describedBy) => <input type="date" required {...bind('date', describedBy)} />}
      </Field>
      <Field
        id={idOf('budget')}
        label="Budget (INR)"
        hint={`₹${LIMITS.minBudget.toLocaleString('en-IN')} to ₹${LIMITS.maxBudget.toLocaleString('en-IN')}`}
        error={errors.budget}
      >
        {(describedBy) => (
          <input
            type="number"
            inputMode="numeric"
            required
            min={LIMITS.minBudget}
            max={LIMITS.maxBudget}
            {...bind('budget', describedBy)}
          />
        )}
      </Field>
      <Field
        id={idOf('guests')}
        label="Number of guests"
        hint={`1 to ${LIMITS.maxGuests}`}
        error={errors.guests}
      >
        {(describedBy) => (
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={LIMITS.maxGuests}
            {...bind('guests', describedBy)}
          />
        )}
      </Field>
      <div className="actions">
        <button type="submit" className="primary" disabled={disabled}>
          {disabled ? 'Agents are working…' : 'Plan my event'}
        </button>
        {disabled && onCancel !== undefined && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel planning
          </button>
        )}
      </div>
    </form>
  );
}
