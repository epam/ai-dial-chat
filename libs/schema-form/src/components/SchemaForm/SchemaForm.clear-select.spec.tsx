import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { collectFormValues, parseFormSchema } from '../../parse-form-schema';
import { SchemaForm } from './SchemaForm';

/* Exercise the renderer's null callback independently of its select UI. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  SchemaRenderer: ({
    onChange,
  }: {
    onChange: (values: Record<string, unknown>) => void;
  }) => (
    <>
      <button onClick={() => onChange({ plan: 'Pro' })}>Choose Pro</button>
      <button onClick={() => onChange({ plan: null })}>Clear plan</button>
    </>
  ),
}));

describe('SchemaForm — required select', () => {
  it('disables Submit and omits the previous choice when a required select is cleared', async () => {
    const parsed = parseFormSchema({
      properties: { plan: { type: 'string', enum: ['Basic', 'Pro'] } },
      required: ['plan'],
    });
    if (!parsed) throw new Error('schema did not parse');
    const onSubmit = vi.fn();
    render(<SchemaForm parsed={parsed} onSubmit={onSubmit} />);

    const submit = screen.getByRole('button', {
      name: 'Submit',
    }) as HTMLButtonElement;
    await userEvent.click(screen.getByRole('button', { name: 'Choose Pro' }));
    expect(submit.disabled).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Clear plan' }));
    expect(submit.disabled).toBe(true);
    await userEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(collectFormValues(parsed.fields, { plan: null })).toStrictEqual({});
  });
});
