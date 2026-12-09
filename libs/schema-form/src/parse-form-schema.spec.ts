import { describe, expect, it } from 'vitest';
import { parseFormSchema } from './parse-form-schema';

describe('parseFormSchema — whole form_schema is the form', () => {
  it('parses fields from the schema root properties', () => {
    const parsed = parseFormSchema({
      type: 'object',
      title: 'Pick a plan',
      description: 'Choose your plan',
      required: ['plan'],
      properties: {
        plan: { type: 'string', title: 'Plan' },
        seats: { type: 'integer', title: 'Seats', minimum: 1 },
      },
    });
    expect(parsed?.title).toBe('Pick a plan');
    expect(parsed?.description).toBe('Choose your plan');
    expect(parsed?.fields).toEqual([
      {
        key: 'plan',
        type: 'string',
        title: 'Plan',
        description: undefined,
        required: true,
        default: undefined,
        minLength: undefined,
      },
      {
        key: 'seats',
        type: 'integer',
        title: 'Seats',
        description: undefined,
        required: false,
        default: undefined,
        minimum: 1,
      },
    ]);
  });

  it('skips dial:widget "buttons" — it is a starter-like widget, not a form field', () => {
    const parsed = parseFormSchema({
      type: 'object',
      properties: {
        button: {
          'dial:widget': 'buttons',
          oneOf: [
            { const: 0, title: 'Approve' },
            { const: 1, title: 'Decline' },
          ],
        },
        note: { type: 'string' },
      },
    });
    expect(parsed?.fields.map((f) => f.key)).toEqual(['note']);
  });

  it('returns undefined when the schema has only a buttons widget', () => {
    expect(
      parseFormSchema({
        properties: {
          button: {
            'dial:widget': 'buttons',
            oneOf: [{ const: 0, title: 'Approve' }],
          },
        },
      }),
    ).toBeUndefined();
  });

  it('returns undefined when there is no schema or no properties', () => {
    expect(parseFormSchema(undefined)).toBeUndefined();
    expect(parseFormSchema({ type: 'object' })).toBeUndefined();
    expect(parseFormSchema({ properties: {} })).toBeUndefined();
  });

  it('returns undefined when every property is unsupported', () => {
    expect(
      parseFormSchema({
        properties: { tags: { type: 'array' }, nested: { type: 'object' } },
      }),
    ).toBeUndefined();
  });

  it('skips unsupported properties without blocking the rest', () => {
    const parsed = parseFormSchema({
      properties: {
        tags: { type: 'array' },
        name: { type: 'string' },
      },
    });
    expect(parsed?.fields.map((f) => f.key)).toEqual(['name']);
  });

  it('parses enum and oneOf selects, boolean checkbox, number with minimum', () => {
    const parsed = parseFormSchema({
      properties: {
        color: { type: 'string', enum: ['red', 'blue'] },
        mode: {
          type: 'string',
          oneOf: [
            { const: 'a', title: 'A' },
            { const: 'b', title: 'B' },
          ],
        },
        flag: { type: 'boolean', default: true },
        count: { type: 'number', minimum: 0, default: 5 },
      },
    });
    expect(parsed?.fields.map((f) => f.type)).toEqual([
      'select',
      'select',
      'boolean',
      'number',
    ]);
    expect(parsed?.fields[0].options).toEqual([
      { const: 'red', title: 'red' },
      { const: 'blue', title: 'blue' },
    ]);
    expect(parsed?.fields[2].default).toBe(true);
    expect(parsed?.fields[3].minimum).toBe(0);
  });

  it('falls back to the property key when title is absent', () => {
    const parsed = parseFormSchema({
      properties: { first_name: { type: 'string' } },
    });
    expect(parsed?.fields[0].title).toBe('first_name');
  });

  it('removes legacy suggestions and unsupported required properties from the renderer schema', () => {
    const parsed = parseFormSchema({
      required: ['button', 'starter', 'tags', 'note'],
      properties: {
        button: { type: 'string', oneOf: [{ const: 0, title: 'Yes' }] },
        starter: { oneOf: [{ const: 1, title: 'Start' }] },
        tags: { type: 'array' },
        note: { type: 'string' },
      },
    });
    expect(Object.keys(parsed?.schema.properties ?? {})).toEqual(['note']);
    expect(parsed?.schema.required).toEqual(['note']);
  });
});
