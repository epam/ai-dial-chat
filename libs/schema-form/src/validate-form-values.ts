import type { FormField } from './parse-form-schema';

/** Localizable validation failures. */
export enum FieldErrorCode {
  Required = 'required',
  MinLength = 'minLength',
  Minimum = 'minimum',
}
export type FieldError = { code: FieldErrorCode; min?: number } | undefined;
export type FormErrors = Record<string, FieldError>;

/** Validate the supported constraints before a submission. */
export const validateFormValues = (
  fields: FormField[],
  values: Record<string, unknown>,
): FormErrors => {
  const errors: FormErrors = Object.create(null);
  for (const f of fields) {
    const v = Object.prototype.hasOwnProperty.call(values, f.key)
      ? values[f.key]
      : undefined;
    /* A select reports null until a choice is made — that is "empty". */
    if (f.required && (v === undefined || v === null || v === '')) {
      errors[f.key] = { code: FieldErrorCode.Required };
      continue;
    }
    if (
      f.type === 'string' &&
      typeof v === 'string' &&
      f.minLength !== undefined &&
      v.length > 0 &&
      v.length < f.minLength
    ) {
      errors[f.key] = { code: FieldErrorCode.MinLength, min: f.minLength };
      continue;
    }
    if (
      (f.type === 'number' || f.type === 'integer') &&
      typeof v === 'number' &&
      Number.isFinite(v) &&
      f.minimum !== undefined &&
      v < f.minimum
    ) {
      errors[f.key] = { code: FieldErrorCode.Minimum, min: f.minimum };
      continue;
    }
  }
  return errors;
};

/** Whether all visible fields pass validation. */
export const isFormValid = (errors: FormErrors): boolean =>
  Object.values(errors).every((e) => e === undefined);
