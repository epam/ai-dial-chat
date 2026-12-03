import {
  type TextRefinementResult,
  TextRefinementState,
} from '@epam/ai-dial-chat-shared';
import { render, renderHook, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  type UseSkillMetadataFieldsOptions,
  useSkillMetadataFields,
} from '../useSkillMetadataFields';

const buildRefinement = (): TextRefinementResult => ({
  state: TextRefinementState.Idle,
  isPending: false,
  canRefine: true,
  canUndo: false,
  refine: vi.fn(async () => undefined),
  undo: vi.fn(),
  reset: vi.fn(),
});

const renderFields = (options?: Partial<UseSkillMetadataFieldsOptions>) =>
  renderHook(() =>
    useSkillMetadataFields({
      values: { name: 'skill', description: 'Says hi', instructions: '# Hi' },
      errors: undefined,
      labels: {},
      updateValues: vi.fn(),
      descriptionRefinement: buildRefinement(),
      onRefineDescription: undefined,
      isRefining: false,
      isSubmitting: false,
      refinementStyles: {
        feedbackClassName: 'feedback',
        errorClassName: 'error',
      },
      ...options,
    }),
  );

const renderDescription = (options: Partial<UseSkillMetadataFieldsOptions>) => {
  const { result } = renderFields({
    onRefineDescription: vi.fn(async () => 'Refined'),
    ...options,
  });
  const { renderRefinableDescription } = result.current;
  if (!renderRefinableDescription)
    throw new Error('renderRefinableDescription is undefined');
  render(
    <>
      {renderRefinableDescription(
        <textarea id="description-field" defaultValue="Says hi" />,
        'description-field',
      )}
    </>,
  );
};

describe('useSkillMetadataFields', () => {
  it('carries the name and description with empty deployment fields', () => {
    const { result } = renderFields();

    expect(result.current.metadataValues).toEqual({
      name: 'skill',
      description: 'Says hi',
      iconUrl: '',
      version: '',
      topics: [],
      otherLocales: [],
    });
  });

  it('passes the name and description errors', () => {
    const { result } = renderFields({
      errors: { name: 'Taken', description: 'Required', instructions: 'x' },
    });

    expect(result.current.metadataErrors).toEqual({
      name: 'Taken',
      description: 'Required',
    });
  });

  it('defaults the labels to English and drops the form aria-label', () => {
    const { result } = renderFields();
    const { form } = result.current.metadataLabels;

    expect(form?.name).toEqual({
      label: 'Name',
      placeholder: 'good-morning-breakfast',
    });
    expect(form?.description).toEqual({
      label: 'Description',
      placeholder: 'What this skill does and when to use it',
    });
    expect(form).toHaveProperty('ariaLabel', undefined);
  });

  it('takes label overrides', () => {
    const { result } = renderFields({
      labels: {
        nameLabel: 'Nom',
        namePlaceholder: 'nom-de-skill',
        descriptionLabel: 'Description FR',
        descriptionPlaceholder: 'Ce que fait le skill',
      },
    });
    const { form } = result.current.metadataLabels;

    expect(form?.name).toEqual({ label: 'Nom', placeholder: 'nom-de-skill' });
    expect(form?.description).toEqual({
      label: 'Description FR',
      placeholder: 'Ce que fait le skill',
    });
  });

  it('updates only the name for a name patch', () => {
    const updateValues = vi.fn();
    const descriptionRefinement = buildRefinement();
    const { result } = renderFields({ updateValues, descriptionRefinement });

    result.current.handleMetadataChange({ name: 'renamed' });

    expect(updateValues).toHaveBeenCalledOnce();
    expect(updateValues).toHaveBeenCalledWith({ name: 'renamed' });
    expect(descriptionRefinement.reset).not.toHaveBeenCalled();
  });

  it('resets the description refinement before applying a description patch', () => {
    const descriptionRefinement = buildRefinement();
    const updateValues = vi.fn(() => {
      expect(descriptionRefinement.reset).toHaveBeenCalledOnce();
    });
    const { result } = renderFields({ updateValues, descriptionRefinement });

    result.current.handleMetadataChange({ description: 'New' });

    expect(updateValues).toHaveBeenCalledWith({ description: 'New' });
  });

  it('offers no description renderer without onRefineDescription', () => {
    const { result } = renderFields();

    expect(result.current.renderRefinableDescription).toBeUndefined();
  });

  it('wraps the textarea in a labelled refinement field', () => {
    renderDescription({});

    const group = screen.getByRole('group', { name: /^Description/ });
    expect(within(group).getByRole('textbox')).toBeTruthy();
    expect(
      within(group).getByRole<HTMLButtonElement>('button', {
        name: 'Refine with AI',
      }).disabled,
    ).toBe(false);
  });

  it.each([
    ['refining', { isRefining: true }],
    ['submitting', { isSubmitting: true }],
  ])('disables the refinement action while %s', (_name, flags) => {
    renderDescription(flags);

    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Refine with AI' })
        .disabled,
    ).toBe(true);
  });
});
