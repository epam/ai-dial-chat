import { buildCssVars } from '@epam/ai-dial-chat-shared';
import {
  PrimaryButton,
  LiveRegion,
  SchemaRenderer,
  SchemaRendererVariant,
  type JsonSchema,
} from '@epam/ai-dial-ui-kit';
import { useState, useMemo, useId, useRef } from 'react';
import type { ParsedFormSchema } from '../../parse-form-schema';
import {
  validateFormValues,
  isFormValid,
  type FieldError,
} from '../../validate-form-values';
import styles from './SchemaForm.module.scss';

export const SCHEMA_FORM_CLASS = 'dial-schema-form-root';

export interface SchemaFormLabels {
  submitLabel?: string;
  requiredLabel?: string;
  minLengthLabel?: string;
  minimumLabel?: string;
}

export interface SchemaFormColors {
  background?: string;
  border?: string;
  text?: string;
}

export interface SchemaFormProps {
  /** Original message `form_schema` with the `dial:widget: "buttons"` property removed. */
  schema: JsonSchema;
  /** The same schema as a DIAL deployment configuration schema (the wire type `parseFormSchema` returns). */
  /** Parsed fields used for the submit gate validation. */
  parsed: ParsedFormSchema;
  onSubmit: (values: Record<string, unknown>) => void;
  labels?: SchemaFormLabels;
  colors?: SchemaFormColors;
  disabled?: boolean;
}

const defaultLabels: Required<SchemaFormLabels> = {
  submitLabel: 'Submit',
  requiredLabel: 'Required',
  minLengthLabel: 'Minimum length is {min}',
  minimumLabel: 'Minimum value is {min}',
};

const formatError = (
  error: FieldError,
  labels: Required<SchemaFormLabels>,
): string | undefined => {
  if (!error) return undefined;
  if (error.code === 'minLength')
    return labels.minLengthLabel.replace('{min}', String(error.min));
  if (error.code === 'minimum')
    return labels.minimumLabel.replace('{min}', String(error.min));
  return labels.requiredLabel;
};

export const SchemaForm = ({
  schema,
  parsed,
  onSubmit,
  labels: labelsProp,
  colors,
  disabled,
}: SchemaFormProps) => {
  const labels = { ...defaultLabels, ...labelsProp };
  const headingId = useId();

  const initialValues = useMemo(() => {
    const v: Record<string, unknown> = {};
    for (const f of parsed.fields) {
      if (f.default !== undefined) v[f.key] = f.default;
      else if (f.type === 'boolean') v[f.key] = false;
      else v[f.key] = '';
    }
    return v;
  }, [parsed]);

  const [values, setValues] = useState<Record<string, unknown>>(initialValues);
  /* Merge renderer-reported values over the seeded defaults so untouched
   * fields keep their default instead of being dropped from the submit. */
  /* The renderer reports null when a select is cleared; keep the last
   * non-null value per key so a cleared select does not wipe a prior pick. */
  const lastValuesRef = useRef<Record<string, unknown>>({});
  const effectiveValues = useMemo(() => {
    const merged = { ...initialValues, ...values };
    for (const [key, v] of Object.entries(values)) {
      if (v !== null && v !== undefined) lastValuesRef.current[key] = v;
      else if (key in lastValuesRef.current)
        merged[key] = lastValuesRef.current[key];
    }
    return merged;
  }, [initialValues, values]);
  const errors = useMemo(
    () => validateFormValues(parsed.fields, effectiveValues),
    [parsed.fields, effectiveValues],
  );
  const valid = isFormValid(errors);

  const handleSubmit = () => {
    if (!valid) return;
    onSubmit(effectiveValues);
  };

  const cssVars = buildCssVars({
    '--schema-form-bg': colors?.background,
    '--schema-form-border': colors?.border,
    '--schema-form-text': colors?.text,
  });

  return (
    <div
      className={`${styles.root} ${SCHEMA_FORM_CLASS}`}
      style={cssVars}
      role="group"
      aria-labelledby={headingId}
    >
      {parsed.title && (
        <h3
          id={headingId}
          className={`${styles.heading} dial-small-semi-text text-primary`}
        >
          {parsed.title}
        </h3>
      )}
      {parsed.description && (
        <p className={`${styles.description} dial-small-text text-secondary`}>
          {parsed.description}
        </p>
      )}
      <LiveRegion visuallyHidden>
        {Object.entries(errors)
          .filter(([, e]) => e)
          .map(([key, e]) => `${key}: ${formatError(e, labels)}`)
          .join(', ')}
      </LiveRegion>
      <SchemaRenderer
        schema={schema as JsonSchema}
        variant={SchemaRendererVariant.Flat}
        readonly={disabled}
        defaultValue={initialValues}
        onChange={setValues}
      />
      <PrimaryButton
        className={styles.submit}
        label={labels.submitLabel}
        onClick={handleSubmit}
        disabled={!valid || disabled}
      />
    </div>
  );
};
