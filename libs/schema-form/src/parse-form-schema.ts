import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';

export type FormFieldType =
  'string' | 'number' | 'integer' | 'boolean' | 'select';

export interface FormFieldOption {
  const: string | number;
  title: string;
}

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

export interface ParsedFormSchema {
  title?: string;
  description?: string;
  fields: FormField[];
  /** The original schema with `dial:widget: "buttons"` properties removed, ready for a schema-driven renderer. */
  schema: DeploymentConfigurationSchema;
}

const parseOptions = (raw: unknown): FormFieldOption[] => {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((o) => {
    if (!o || typeof o !== 'object') return [];
    const e = o as Record<string, unknown>;
    if (
      (typeof e.const === 'string' || typeof e.const === 'number') &&
      e.const !== undefined
    ) {
      return [
        {
          const: e.const as string | number,
          title: typeof e.title === 'string' ? e.title : String(e.const),
        },
      ];
    }
    return [];
  });
};

/**
 * Parses a whole message `form_schema` into form fields. The schema root is
 * the form: fields come from `schema.properties`, the heading from
 * `schema.title`, the caption from `schema.description`, required keys from
 * `schema.required`. A property marked `dial:widget: "buttons"` is NOT a form
 * field — it is a buttons widget rendered separately (see
 * `getFormButtonsFromSchema` in chat-hooks) and is skipped here.
 * Unsupported shapes (arrays, nested objects, unknown types) are skipped.
 * Returns `undefined` when no supported field remains.
 */
export const parseFormSchema = (
  schema: DeploymentConfigurationSchema | null | undefined,
): ParsedFormSchema | undefined => {
  const props = schema?.properties;
  if (!props || typeof props !== 'object') return undefined;

  const required = Array.isArray(schema?.required)
    ? (schema.required as string[])
    : [];
  const fields: FormField[] = [];

  for (const [key, raw] of Object.entries(props)) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    const type = p.type as string | undefined;
    const title = typeof p.title === 'string' ? p.title : key;
    const description =
      typeof p.description === 'string' ? p.description : undefined;
    const isRequired = required.includes(key);
    const def = p.default;
    const minLength = typeof p.minLength === 'number' ? p.minLength : undefined;
    const minimum = typeof p.minimum === 'number' ? p.minimum : undefined;

    /* Buttons widgets are starter-like, not form fields — skip them here. */
    if (p['dial:widget'] === 'buttons') continue;
    if (type === 'string' && Array.isArray(p.oneOf)) {
      const options = parseOptions(p.oneOf);
      if (options.length > 0) {
        fields.push({
          key,
          type: 'select',
          title,
          description,
          required: isRequired,
          default: def,
          options,
        });
        continue;
      }
    }
    if (type === 'string' && Array.isArray(p.enum)) {
      const options = (p.enum as unknown[]).flatMap((v) =>
        typeof v === 'string' || typeof v === 'number'
          ? [{ const: v, title: String(v) }]
          : [],
      );
      if (options.length > 0) {
        fields.push({
          key,
          type: 'select',
          title,
          description,
          required: isRequired,
          default: def,
          options,
        });
        continue;
      }
    }
    if (type === 'string') {
      fields.push({
        key,
        type: 'string',
        title,
        description,
        required: isRequired,
        default: def,
        minLength,
      });
      continue;
    }
    if (type === 'number' || type === 'integer') {
      fields.push({
        key,
        type: type as FormFieldType,
        title,
        description,
        required: isRequired,
        default: def,
        minimum,
      });
      continue;
    }
    if (type === 'boolean') {
      fields.push({
        key,
        type: 'boolean',
        title,
        description,
        required: isRequired,
        default: def,
      });
      continue;
    }
  }

  if (fields.length === 0) return undefined;
  /* Strip buttons widgets so a schema-driven renderer does not render them as fields. */
  const formProperties = Object.fromEntries(
    Object.entries(props).filter(
      ([, raw]) =>
        !raw ||
        typeof raw !== 'object' ||
        (raw as Record<string, unknown>)['dial:widget'] !== 'buttons',
    ),
  );
  return {
    title: typeof schema?.title === 'string' ? schema.title : undefined,
    description:
      typeof schema?.description === 'string' ? schema.description : undefined,
    fields,
    schema: { ...schema, properties: formProperties },
  };
};
