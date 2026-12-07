import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SkillEditorProps } from '../../../models/skill-editor-props';
import { SkillEditor } from '../SkillEditor';

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () =>
    Promise.resolve({
      MarkdownEditor: ({
        id,
        value,
        onChange,
      }: {
        id?: string;
        value: string;
        onChange: (value: string) => void;
      }) => (
        <div>
          <textarea
            id={id}
            aria-label="Instructions"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <button onClick={() => onChange(value + '**bold**')}>Bold</button>
        </div>
      ),
    }),
}));
const deferred = () => {
  let resolve!: (text: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const group = (name: string) =>
  within(screen.getByRole('group', { name: new RegExp('^' + name) }));
const action = (name = 'Description') =>
  group(name).getByRole<HTMLButtonElement>('button', {
    name: 'Refine with AI',
  });
const regenerate = (name = 'Description') =>
  group(name).getByRole<HTMLButtonElement>('button', { name: 'Regenerate' });
const restore = (name = 'Description') =>
  group(name).getByRole<HTMLButtonElement>('button', {
    name: 'Restore original',
  });
const field = (name = 'Description') =>
  screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: new RegExp('^' + name),
  });

vi.mock('@epam/ai-dial-react-file-manager', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  DialFoldersTree: () => null,
}));
const initialValues = {
  name: 'skill',
  description: 'Original',
  instructions: 'Original instructions',
};
const Harness = ({
  onSubmit = vi.fn(),
  ...props
}: Partial<SkillEditorProps>) => (
  <SkillEditor
    title="Skill"
    backAriaLabel="Back"
    onBack={vi.fn()}
    onCancel={vi.fn()}
    files={[]}
    fileActions={{
      validateBatch: vi.fn(),
      commitBatch: vi.fn(),
      onRemoveNode: vi.fn(),
    }}
    initialValues={initialValues}
    {...props}
    labels={{ createLabel: 'Save', ...props.labels }}
    onSubmit={onSubmit}
  />
);

describe('text refinement authoring', () => {
  it('is opt-in per field and disables whitespace', async () => {
    const { rerender } = render(<Harness />);
    await screen.findByRole('textbox', { name: 'Instructions' });
    expect(screen.queryByRole('button', { name: 'Refine with AI' })).toBeNull();
    rerender(<Harness onRefineDescription={vi.fn()} />);
    expect(
      screen.getAllByRole('button', { name: 'Refine with AI' }),
    ).toHaveLength(1);
    fireEvent.change(field(), { target: { value: '  ' } });
    expect(action().disabled).toBe(true);
  });
  it('coordinates both actions and Save, locks only the refining field, and preserves sibling edits', async () => {
    const pending = deferred();
    const refine = vi.fn<
      (value: string, signal: AbortSignal) => Promise<string>
    >(() => pending.promise);
    const other = vi.fn();
    const submit = vi.fn();
    render(
      <Harness
        onRefineDescription={refine}
        onRefineInstructions={other}
        onSubmit={submit}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });
    fireEvent.click(action());
    const pendingAction = group('Description').getByRole<HTMLButtonElement>(
      'button',
      { name: 'Refining' },
    );
    fireEvent.click(pendingAction);
    expect(refine).toHaveBeenCalledTimes(1);
    expect(pendingAction.disabled).toBe(true);
    expect(action('Instructions').disabled).toBe(true);
    for (const save of screen.getAllByRole<HTMLButtonElement>('button', {
      name: 'Save',
    })) {
      expect(save.disabled).toBe(true);
      fireEvent.click(save);
    }
    expect(submit).not.toHaveBeenCalled();
    expect(field().readOnly).toBe(true);
    expect(field('Instructions').readOnly).toBe(false);
    /* Focus and inherited ARIA/direction/layout hooks have no semantic query. */
    // eslint-disable-next-line testing-library/no-node-access
    expect(field().closest('[aria-busy]')?.getAttribute('aria-busy')).toBe(
      'true',
    );
    expect(group('Description').getByRole('status').textContent).toContain(
      'Refining text',
    );
    fireEvent.change(field('Instructions'), {
      target: { value: 'Sibling edited' },
    });
    await act(async () => pending.resolve('Refined'));
    expect(field().value).toBe('Refined');
    expect(field().readOnly).toBe(false);
    expect(field('Instructions').value).toBe('Sibling edited');
    await userEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Refined' }),
    );
  });
  it('a toolbar edit cancels instructions, and each field keeps its own Restore original', async () => {
    const pending = deferred();
    const refine = vi
      .fn()
      .mockResolvedValueOnce('Better instructions')
      .mockImplementationOnce(() => pending.promise);
    render(
      <Harness
        onRefineDescription={async () => 'Better description'}
        onRefineInstructions={refine}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });
    await userEvent.click(action());
    await userEvent.click(action('Instructions'));
    expect(
      screen.getAllByRole('button', { name: 'Restore original' }),
    ).toHaveLength(2);
    await userEvent.click(regenerate('Instructions'));
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(refine.mock.calls[1][1].aborted).toBe(true);
    await act(async () => pending.resolve('Late'));
    expect(field('Instructions').value).toBe('Better instructions**bold**');
    expect(restore().disabled).toBe(false);
  });
  it('keeps the kit input-caption styling on the no-change status by default', async () => {
    render(<Harness onRefineDescription={async () => 'Original'} />);
    await userEvent.click(action());
    const caption = group('Description').getByText('No changes were needed.');
    expect(caption.className).toContain('dial-tiny-text');
    expect(caption.className).toContain('text-secondary');
  });
  it.each(['Cancel', 'Back'])('cancels on %s', async (mode) => {
    const pending = deferred();
    const refine = vi.fn<
      (value: string, signal: AbortSignal) => Promise<string>
    >(() => pending.promise);
    render(<Harness onRefineDescription={refine} />);
    await userEvent.click(action());
    await userEvent.click(screen.getAllByRole('button', { name: mode })[0]);
    expect(refine.mock.calls[0][1].aborted).toBe(true);
    await act(async () => pending.resolve('Late'));
  });
  it('supports supplied Arabic labels, RTL, keyboard activation and public styles', async () => {
    const refine = vi.fn(async () => '\u0645\u062d\u0633\u0646');
    const { container } = render(
      <div dir="rtl">
        <Harness
          onRefineDescription={refine}
          labels={{
            refineWithAiLabel:
              '\u062a\u062d\u0633\u064a\u0646 \u0627\u0644\u0646\u0635 \u0628\u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064a',
            refineUndoLabel: '\u062a\u0631\u0627\u062c\u0639',
            refineSuccessAriaLabel:
              '\u062a\u0645 \u0627\u0644\u062a\u062d\u0633\u064a\u0646',
          }}
          styles={{
            colors: { refineActionText: '#111111', refineErrorText: '#880000' },
            typography: {
              refineFeedbackClassName: 'custom-feedback',
            },
          }}
        />
      </div>,
    );
    const button = screen.getByRole('button', {
      name: '\u062a\u062d\u0633\u064a\u0646 \u0627\u0644\u0646\u0635 \u0628\u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064a',
    });
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(refine).toHaveBeenCalledTimes(1);
    expect(group('Description').getByRole('status').textContent).toContain(
      '\u062a\u0645 \u0627\u0644\u062a\u062d\u0633\u064a\u0646',
    );
    /* Focus and inherited ARIA/direction/layout hooks have no semantic query. */
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
    /* Focus and inherited ARIA/direction/layout hooks have no semantic query. */
    expect(button.parentElement?.className).toContain('ms-auto');
    // eslint-disable-next-line testing-library/no-node-access
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });
});

describe('accepted refinement', () => {
  it('reports the full values object with the refined description', async () => {
    const onValuesChange = vi.fn();
    render(
      <Harness
        onRefineDescription={async () => 'Refined'}
        onValuesChange={onValuesChange}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    await userEvent.click(action());

    await waitFor(() =>
      expect(onValuesChange).toHaveBeenLastCalledWith({
        name: 'skill',
        description: 'Refined',
        instructions: 'Original instructions',
      }),
    );
  });
});

describe('draft replacement', () => {
  it('cancels an equal-text draft replacement and clears Restore original', async () => {
    const pending = deferred();
    const refine = vi.fn<
      (value: string, signal: AbortSignal) => Promise<string>
    >(() => pending.promise);
    const { rerender } = render(
      <Harness onRefineDescription={refine} initialValues={initialValues} />,
    );
    await userEvent.click(action());
    rerender(
      <Harness
        onRefineDescription={refine}
        initialValues={{ ...initialValues }}
      />,
    );
    expect(refine.mock.calls[0][1].aborted).toBe(true);
    await act(async () => pending.resolve('Late'));
    expect(field().value).toBe('Original');
    expect(
      screen.queryByRole('button', { name: 'Restore original' }),
    ).toBeNull();
  });
});

describe('description generation', () => {
  const emptyValues = { ...initialValues, description: '' };
  const generate = () =>
    group('Description').getByRole<HTMLButtonElement>('button', {
      name: 'Generate with AI',
    });

  it('offers Generate with AI on an empty Description and calls the host with the current Name', async () => {
    const refine = vi.fn();
    const generateDescription = vi.fn().mockResolvedValue('Generated');
    render(
      <Harness
        initialValues={emptyValues}
        onRefineDescription={refine}
        onGenerateDescription={generateDescription}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    await userEvent.click(generate());

    expect(generateDescription).toHaveBeenCalledWith(
      { name: initialValues.name, topics: [] },
      expect.any(AbortSignal),
    );
    expect(refine).not.toHaveBeenCalled();
    await waitFor(() => expect(field().value).toBe('Generated'));
    expect(restore().disabled).toBe(false);
  });

  it('keeps the empty Description action disabled when generation is off', async () => {
    render(
      <Harness initialValues={emptyValues} onRefineDescription={vi.fn()} />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    expect(action().disabled).toBe(true);
    expect(
      screen.queryByRole('button', { name: 'Generate with AI' }),
    ).toBeNull();
  });

  it('disables Generate while the Name is blank and enables it with a Name', async () => {
    render(
      <Harness
        initialValues={emptyValues}
        onRefineDescription={vi.fn()}
        onGenerateDescription={vi.fn()}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });
    const name = screen.getByRole<HTMLInputElement>('textbox', {
      name: /^Name/,
    });

    fireEvent.change(name, { target: { value: '' } });
    expect(generate().disabled).toBe(true);

    fireEvent.change(name, { target: { value: 'skill' } });
    expect(generate().disabled).toBe(false);
  });

  it('keeps Refine with AI enabled for a filled Description with a blank Name', async () => {
    render(
      <Harness onRefineDescription={vi.fn()} onGenerateDescription={vi.fn()} />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    fireEvent.change(
      screen.getByRole<HTMLInputElement>('textbox', { name: /^Name/ }),
      { target: { value: '' } },
    );

    expect(action().disabled).toBe(false);
  });

  it('leaves Instructions refinement unchanged when generation is on', async () => {
    const refineInstructions = vi.fn().mockResolvedValue('Better');
    render(
      <Harness
        onRefineDescription={vi.fn()}
        onRefineInstructions={refineInstructions}
        onGenerateDescription={vi.fn()}
      />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    await userEvent.click(action('Instructions'));

    expect(refineInstructions).toHaveBeenCalledWith(
      'Original instructions',
      expect.any(AbortSignal),
    );
  });
});
