import {
  type TextRefinementResult,
  TextRefinementState,
} from '@epam/ai-dial-chat-shared';
import { EditorThemes } from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SkillInstructionsFieldProps } from '../../../models/skill-instructions-field-props';
import { SkillInstructionsField } from '../SkillInstructionsField';

/* The lazy editor loads once per module; the first test holds it back to see the Suspense fallback. */
let releaseEditor: () => void = () => undefined;
const editorGate = new Promise<void>((resolve) => {
  releaseEditor = resolve;
});

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: async () => {
    await editorGate;
    return {
      MarkdownEditor: ({
        id,
        ariaLabel,
        value,
        placeholder,
        onChange,
      }: {
        id?: string;
        ariaLabel?: string;
        value: string;
        placeholder?: string;
        onChange: (value: string) => void;
      }) => (
        <textarea
          id={id}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ),
    };
  },
}));

const refinement: TextRefinementResult = {
  state: TextRefinementState.Idle,
  isPending: false,
  canRefine: true,
  canUndo: false,
  refine: vi.fn(async () => undefined),
  undo: vi.fn(),
  reset: vi.fn(),
};

const buildProps = (
  props?: Partial<SkillInstructionsFieldProps>,
): SkillInstructionsFieldProps => ({
  fieldId: 'instructions-field',
  errorId: 'instructions-error',
  capRef: createRef<HTMLDivElement>(),
  value: '# Body',
  onChange: vi.fn(),
  refinement,
  isRefinementEnabled: false,
  disabled: false,
  labels: {},
  error: undefined,
  theme: EditorThemes.light,
  labelClassName: 'helper-label',
  refinementStyles: {},
  ...props,
});

describe('SkillInstructionsField', () => {
  it('shows the loading label while the editor loads, then the editor', async () => {
    const { rerender } = render(<SkillInstructionsField {...buildProps()} />);
    expect(screen.getByLabelText('Loading')).toBeTruthy();

    rerender(
      <SkillInstructionsField
        {...buildProps({ labels: { instructionsLoadingAriaLabel: 'Laden' } })}
      />,
    );
    expect(screen.getByLabelText('Laden')).toBeTruthy();

    await act(async () => releaseEditor());

    expect(
      await screen.findByRole('textbox', { name: 'Instructions' }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Laden')).toBeNull();
  });

  it('gives the editor the field id, the English label and placeholder', async () => {
    render(<SkillInstructionsField {...buildProps()} />);

    const editor = await screen.findByRole('textbox', { name: 'Instructions' });
    expect(editor.id).toBe('instructions-field');
    expect(editor.getAttribute('placeholder')).toBe(
      'Write the skill instructions in Markdown',
    );
  });

  it('takes label and placeholder overrides', async () => {
    render(
      <SkillInstructionsField
        {...buildProps({
          labels: {
            instructionsLabel: 'Anweisungen',
            instructionsPlaceholder: 'Markdown schreiben',
          },
        })}
      />,
    );

    const editor = await screen.findByRole('textbox', { name: 'Anweisungen' });
    expect(editor.getAttribute('placeholder')).toBe('Markdown schreiben');
    expect(screen.getByText('Anweisungen')).toBeTruthy();
  });

  it('renders its own label for the editor only without refinement', async () => {
    const { unmount } = render(<SkillInstructionsField {...buildProps()} />);
    await screen.findByRole('textbox', { name: 'Instructions' });

    expect(screen.getAllByText('Instructions')).toHaveLength(1);
    expect(screen.queryByRole('group')).toBeNull();
    unmount();

    render(
      <SkillInstructionsField {...buildProps({ isRefinementEnabled: true })} />,
    );
    await screen.findByRole('textbox', { name: 'Instructions' });

    expect(screen.getByRole('group', { name: /^Instructions/ })).toBeTruthy();
    expect(screen.getAllByText('Instructions')).toHaveLength(1);
  });

  it('reports an edit through onChange', async () => {
    const onChange = vi.fn();
    render(<SkillInstructionsField {...buildProps({ onChange })} />);

    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Instructions' }),
      { target: { value: '# New' } },
    );

    expect(onChange).toHaveBeenCalledWith('# New');
  });

  it('renders the error with the error id, and nothing without an error', async () => {
    const { rerender } = render(<SkillInstructionsField {...buildProps()} />);
    await screen.findByRole('textbox', { name: 'Instructions' });
    expect(screen.queryByText('Instructions are required')).toBeNull();

    rerender(
      <SkillInstructionsField
        {...buildProps({ error: 'Instructions are required' })}
      />,
    );

    expect(screen.getByText('Instructions are required').id).toBe(
      'instructions-error',
    );
  });
});
