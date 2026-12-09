import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  parseFormSchema,
  type ParsedFormSchema,
} from '../../parse-form-schema';
import { SchemaForm } from './SchemaForm';

const renderForm = (
  parsed: ParsedFormSchema,
  onSubmit: (values: Record<string, unknown>) => void = vi.fn(),
) => render(<SchemaForm parsed={parsed} onSubmit={onSubmit} />);

const toParsed = (
  schema: Parameters<typeof parseFormSchema>[0],
): ParsedFormSchema => {
  const parsed = parseFormSchema(schema);
  if (!parsed) throw new Error('schema did not parse');
  return parsed;
};

describe('SchemaForm — numeric field values', () => {
  const parsed = toParsed({
    type: 'object',
    title: 'Seats',
    properties: {
      seats: { type: 'integer', title: 'Seats', minimum: 1 },
      ratio: { type: 'number', title: 'Ratio' },
    },
    required: ['seats'],
  });

  it('submits integer and number fields as numbers, not strings', async () => {
    const onSubmit = vi.fn();
    renderForm(parsed, onSubmit);

    await userEvent.type(
      screen.getByRole('spinbutton', { name: 'Seats' }),
      '5',
    );
    await userEvent.type(
      screen.getByRole('spinbutton', { name: 'Ratio' }),
      '2.5',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).toHaveBeenCalledWith({ seats: 5, ratio: 2.5 });
  });

  it('omits an untouched optional number from the submitted values', async () => {
    const onSubmit = vi.fn();
    renderForm(parsed, onSubmit);

    await userEvent.type(
      screen.getByRole('spinbutton', { name: 'Seats' }),
      '3',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit.mock.calls).toStrictEqual([[{ seats: 3 }]]);
  });

  it('blocks submit when a number is below minimum', async () => {
    const onSubmit = vi.fn();
    renderForm(parsed, onSubmit);

    await userEvent.type(
      screen.getByRole('spinbutton', { name: 'Seats' }),
      '0',
    );
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    await userEvent.clear(screen.getByRole('spinbutton', { name: 'Seats' }));
    await userEvent.type(
      screen.getByRole('spinbutton', { name: 'Seats' }),
      '3',
    );
    expect((submit as HTMLButtonElement).disabled).toBe(false);

    await userEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({ seats: 3 });
  });
});

describe('SchemaForm — select restores the original const type', () => {
  it('submits the numeric const, not its stringified form', async () => {
    const onSubmit = vi.fn();
    renderForm(
      toParsed({
        type: 'object',
        properties: {
          plan: {
            type: 'string',
            title: 'Plan',
            oneOf: [
              { const: 1, title: 'Basic' },
              { const: 2, title: 'Pro' },
            ],
          },
        },
        required: ['plan'],
      }),
      onSubmit,
    );

    await userEvent.click(screen.getByRole('combobox', { name: /Plan/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Pro' }));
    const submit = screen.getByRole('button', { name: 'Submit' });
    await userEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({ plan: 2 });
  });
});

describe('SchemaForm — validation and defaults', () => {
  it('keeps required fields quiet until edited while blocking submission', async () => {
    renderForm(
      toParsed({
        properties: {
          name: { type: 'string', title: 'Full Name' },
          email: { type: 'string', title: 'Email Address' },
          age: { type: 'integer', title: 'Age' },
        },
        required: ['name', 'email', 'age'],
      }),
    );
    const submit = screen.getByRole('button', {
      name: 'Submit',
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.queryAllByText(/is required|: required/i)).toHaveLength(0);
    const name = screen.getByRole('textbox', { name: /Full Name/ });
    await userEvent.type(name, 'Ada');
    await userEvent.clear(name);
    await userEvent.tab();
    expect(screen.getAllByText(/is required|: required/i)).toHaveLength(1);
    expect(screen.getByText(/is required|: required/i).textContent).toContain(
      'Full Name',
    );
    expect(submit.disabled).toBe(true);
  });

  it('defers minimum errors for an invalid default until that value changes', async () => {
    renderForm(
      toParsed({
        properties: {
          seats: { type: 'integer', title: 'Seats', default: 1, minimum: 5 },
          note: { type: 'string', title: 'Note' },
        },
      }),
    );
    const submit = screen.getByRole('button', {
      name: 'Submit',
    }) as HTMLButtonElement;
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'Hi');
    expect(screen.queryByText(/Minimum value/)).toBeNull();
    expect(submit.disabled).toBe(true);
    const seats = screen.getByRole('spinbutton', { name: 'Seats' });
    await userEvent.clear(seats);
    await userEvent.type(seats, '2');
    expect(screen.getByText(/Minimum value is 5/)).toBeTruthy();
  });

  it('shows validation feedback and keeps untouched defaults in the answer', async () => {
    const onSubmit = vi.fn();
    renderForm(
      toParsed({
        properties: {
          name: { type: 'string', title: 'Name', minLength: 3 },
          seats: { type: 'integer', title: 'Seats', default: 5 },
          enabled: { type: 'boolean', title: 'Enabled', default: true },
        },
        required: ['name'],
      }),
      onSubmit,
    );
    const submit = screen.getByRole('button', {
      name: 'Submit',
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const input = screen.getByRole('textbox', { name: /Name/ });
    await userEvent.type(input, 'A');
    expect(screen.getByText(/Minimum length is 3/)).toBeTruthy();
    expect(submit.disabled).toBe(true);
    await userEvent.type(input, 'da');
    await userEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Ada',
      seats: 5,
      enabled: true,
    });
  });
});
