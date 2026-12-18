import type { FormField } from './parse-form-schema';

export type FieldErrorCode = 'required' | 'minLength' | 'minimum';
export type FieldError = { code: FieldErrorCode; min?: number } | undefined;
export type FormErrors = Record<string, FieldError>;

export const validateFormValues = (
  fields: FormField[],
  values: Record<string, unknown>,
): FormErrors => {
  const errors: FormErrors = {};
  for (const f of fields) {
    const v = values[f.key];
    /* A select reports null until a choice is made — that is "empty". */
    if (f.required && (v === undefined || v === null || v === '')) {
      errors[f.key] = { code: 'required' };
      continue;
    }
    if (
      f.type === 'string' &&
      typeof v === 'string' &&
      f.minLength !== undefined &&
      v.length > 0 &&
      v.length < f.minLength
    ) {
      errors[f.key] = { code: 'minLength', min: f.minLength };
      continue;
    }
    if (
      (f.type === 'number' || f.type === 'integer') &&
      typeof v === 'number' &&
      Number.isFinite(v) &&
      f.minimum !== undefined &&
      v < f.minimum
    ) {
      errors[f.key] = { code: 'minimum', min: f.minimum };
      continue;
    }
  }
  return errors;
};

export const isFormValid = (errors: FormErrors): boolean =>
  Object.values(errors).every((e) => e === undefined);
