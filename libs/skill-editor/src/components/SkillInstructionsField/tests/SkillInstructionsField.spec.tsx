import {
  type TextRefinementResult,
  TextRefinementState,
} from '@epam/ai-dial-chat-shared';
import { EditorThemes, SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws a skeleton of the editor while it loads, announced after the delay, then the editor', async () => {
    vi.useFakeTimers();
    const { rerender } = render(<SkillInstructionsField {...buildProps()} />);
    const regions = screen.getAllByRole('status');
    /* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
    // eslint-disable-next-line testing-library/no-node-access -- see above
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(1);
    expect(screen.queryByText('Loading instructions editor')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(regions).toContain(screen.getByText('Loading instructions editor'));

    rerender(
      <SkillInstructionsField
        {...buildProps({ labels: { instructionsLoadingAriaLabel: 'Laden' } })}
      />,
    );
    expect(regions).toContain(screen.getByText('Laden'));

    vi.useRealTimers();
    await act(async () => releaseEditor());

    expect(
      await screen.findByRole('textbox', { name: 'Instructions' }),
    ).toBeTruthy();
    expect(screen.queryByText('Laden')).toBeNull();
  });

  it('gives the editor the field id, the English label and placeholder', async () => {
    render(<SkillInstructionsField {...buildProps()} />);

    const editor = await screen.findByRole('textbox', { name: 'Instructions' });
    expect(editor.id).toBe('instructions-field');
    expect(editor.getAttribute('placeholder')).toBe(
      'Write the skill instructions in Markdown',
    );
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
