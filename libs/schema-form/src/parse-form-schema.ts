import type {
  DeploymentConfigurationSchema,
  MessageFormValue,
} from '@epam/ai-dial-chat-shared';
import type { JsonSchema } from '@epam/ai-dial-ui-kit';

/** Flat controls supported in an assistant form. */
export enum FormFieldType {
  String = 'string',
  Number = 'number',
  Integer = 'integer',
  Boolean = 'boolean',
  Select = 'select',
}

/** A wire value and its human-readable choice. */
export interface FormFieldOption {
  const: string | number;
  title: string;
}

/** A supported field and its submission constraints. */
export interface FormField {
  key: string;
  type: FormFieldType;
  title: string;
  description?: string;
  required: boolean;
  default?: unknown;
  minLength?: number;
  minimum?: number;
  options?: FormFieldOption[];
}

/** Presentation metadata and the filtered schema consumed by the kit. */
export interface ParsedFormSchema {
  title?: string;
  description?: string;
  fields: FormField[];
  schema: JsonSchema;
}

const parseOptions = (entries: unknown[]): FormFieldOption[] => {
  const labels = new Set<string>();
  return entries.flatMap((entry) => {
    const option =
      entry && typeof entry === 'object' && 'const' in entry
        ? entry
        : { const: entry };
    const value = option.const;
    if (typeof value !== 'string' && typeof value !== 'number') return [];
    const title =
      'title' in option && typeof option.title === 'string'
        ? option.title
        : String(value);
    let label = title || String(value);
    let suffix = 2;
    while (labels.has(label)) label = `${title} (${suffix++})`;
    labels.add(label);
    return [{ const: value, title: label }];
  });
};

/** Build a flat renderer schema without copying suggestion widgets or unsupported fields. */
export const parseFormSchema = (
  schema: DeploymentConfigurationSchema | null | undefined,
): ParsedFormSchema | undefined => {
  if (!schema?.properties) return undefined;
  const required = Array.isArray(schema.required) ? schema.required : [];
  const fields: FormField[] = [];
  for (const [key, p] of Object.entries(schema.properties)) {
    if (!p || typeof p !== 'object' || p['dial:widget'] === 'buttons') continue;
    if ((key === 'button' || key === 'starter') && Array.isArray(p.oneOf))
      continue;
    const choices = p.oneOf ?? p.enum;
    let type: FormFieldType;
    let options: FormFieldOption[] | undefined;
    if (
      Array.isArray(choices) &&
      (p.type === undefined ||
        p.type === 'string' ||
        p.type === 'integer' ||
        p.type === 'number')
    ) {
      options = parseOptions(choices);
      if (!options.length) continue;
      type = FormFieldType.Select;
    } else if (
      p.type === FormFieldType.String ||
      p.type === FormFieldType.Number ||
      p.type === FormFieldType.Integer ||
      p.type === FormFieldType.Boolean
    ) {
      type = p.type;
    } else {
      continue;
    }
    fields.push({
      key,
      type,
      title: typeof p.title === 'string' ? p.title : key,
      description:
        typeof p.description === 'string' ? p.description : undefined,
      required: required.includes(key),
      default: p.default,
      minLength: typeof p.minLength === 'number' ? p.minLength : undefined,
      minimum: typeof p.minimum === 'number' ? p.minimum : undefined,
      options,
    });
  }
  if (!fields.length) return undefined;
  /* The kit reports null for oneOf choices. Use its string enum control and
     map the selected label back to the original typed constant on submit. */
  const properties = Object.fromEntries(
    fields.map(({ key, type, title, description, options }) => [
      key,
      {
        type: type === FormFieldType.Select ? FormFieldType.String : type,
        title,
        description,
        enum: options?.map((o) => o.title),
      },
    ]),
  );
  return {
    title: typeof schema.title === 'string' ? schema.title : undefined,
    description:
      typeof schema.description === 'string' ? schema.description : undefined,
    fields,
    schema: {
      type: 'object',
      properties,
      required: fields.filter((f) => f.required).map((f) => f.key),
    },
  };
};

/** Seed only known fields so a suggestion answer cannot appear as an extra JSON editor. */
export const initialFormValues = (
  fields: FormField[],
  submitted?: MessageFormValue,
) =>
  Object.fromEntries(
    fields.map((f) => {
      const value =
        submitted && Object.prototype.hasOwnProperty.call(submitted, f.key)
          ? submitted[f.key]
          : f.default;
      if (f.options)
        return [f.key, f.options.find((o) => o.const === value)?.title ?? ''];
      if (f.type === FormFieldType.Boolean) return [f.key, value === true];
      if (f.type === FormFieldType.String)
        return [f.key, typeof value === 'string' ? value : ''];
      return [f.key, typeof value === 'number' ? value : ''];
    }),
  );

/** Restrict the completion payload to the supported flat values. */
export const collectFormValues = (
  fields: FormField[],
  values: Record<string, unknown>,
): MessageFormValue =>
  Object.fromEntries(
    fields.flatMap((f) => {
      const raw = values[f.key];
      const value = f.options
        ? f.options.find((o) => o.title === raw)?.const
        : raw;
      if (value === '' && f.type !== FormFieldType.String) return [];
      if (
        typeof value !== 'string' &&
        typeof value !== 'boolean' &&
        typeof value !== 'number'
      )
        return [];
      return [[f.key, value]];
    }),
  );
