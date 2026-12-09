import {
  buildCssVars,
  mergeClasses,
  type MessageFormValue,
} from '@epam/ai-dial-chat-shared';
import {
  PrimaryButton,
  LiveRegion,
  SchemaRenderer,
  SchemaRendererVariant,
  ErrorText,
} from '@epam/ai-dial-ui-kit';
import { useState, useId } from 'react';
import {
  initialFormValues,
  collectFormValues,
  type ParsedFormSchema,
} from '../../parse-form-schema';
import {
  validateFormValues,
  isFormValid,
  FieldErrorCode,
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
  /** Saved answer from the following user turn. */
  submittedValues?: MessageFormValue;
  titleClassName?: string;
  descriptionClassName?: string;
  /** Parsed fields used for the submit gate validation. */
  parsed: ParsedFormSchema;
  onSubmit: (values: MessageFormValue) => void;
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

/** Render an independent form for a single assistant turn. */
export const SchemaForm = ({
  submittedValues,
  titleClassName = 'dial-small-semi-text',
  descriptionClassName = 'dial-small-text',
  parsed,
  onSubmit,
  labels: labelsProp,
  colors,
  disabled,
}: SchemaFormProps) => {
  const labels = { ...defaultLabels, ...labelsProp };
  const headingId = useId();

  const [initialValues] = useState(() =>
    initialFormValues(parsed.fields, submittedValues),
  );
  const [values, setValues] = useState<Record<string, unknown>>(initialValues);
  const [edited, setEdited] = useState<Set<string>>(() => new Set());
  const handleChange = (next: Record<string, unknown>) => {
    const changed = parsed.fields
      .filter(({ key }) => next[key] !== values[key])
      .map(({ key }) => key);
    setEdited((previous) => new Set([...previous, ...changed]));
    setValues(next);
  };
  const answer = collectFormValues(parsed.fields, values);
  const errors = validateFormValues(parsed.fields, answer);
  const valid = isFormValid(errors);

  const handleSubmit = () => {
    if (valid && !disabled) onSubmit(answer);
  };

  const cssVars = buildCssVars({
    '--schema-form-bg': colors?.background,
    '--schema-form-border': colors?.border,
    '--schema-form-text': colors?.text,
  });

  return (
    <div
      className={mergeClasses(
        styles.root,
        SCHEMA_FORM_CLASS,
        'w-full min-w-0 desktop:max-w-[640px]',
      )}
      style={cssVars}
      role="group"
      aria-labelledby={parsed.title ? headingId : undefined}
    >
      {parsed.title && (
        <h3
          id={headingId}
          className={mergeClasses(styles.heading, titleClassName)}
        >
          {parsed.title}
        </h3>
      )}
      {parsed.description && (
        <p className={mergeClasses(styles.description, descriptionClassName)}>
          {parsed.description}
        </p>
      )}
      <SchemaRenderer
        schema={parsed.schema}
        variant={SchemaRendererVariant.Flat}
        readonly={disabled}
        defaultValue={initialValues}
        skipUntouched
        onChange={handleChange}
      />
      <LiveRegion>
        {!disabled &&
          parsed.fields.map(
            ({ key, title }) =>
              edited.has(key) &&
              errors[key] &&
              errors[key].code !== FieldErrorCode.Required && (
                <ErrorText
                  key={key}
                  text={`${title}: ${formatError(errors[key], labels)}`}
                />
              ),
          )}
      </LiveRegion>
      <PrimaryButton
        className={styles.submit}
        label={labels.submitLabel}
        onClick={handleSubmit}
        disabled={!valid || disabled}
      />
    </div>
  );
};
