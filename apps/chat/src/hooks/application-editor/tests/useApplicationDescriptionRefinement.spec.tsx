import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TextRefinementI18nKeys } from '../../../constants/translation-keys';
import { generateDescription } from '../../../server-api/metadata-generation.api';
import {
  useIsTextRefinementAvailable,
  useTextRefinementCallback,
} from '../../useTextRefinementCallback';
import { useApplicationDescriptionRefinement } from '../useApplicationDescriptionRefinement';

vi.mock('../../useTextRefinementCallback', () => ({
  useIsTextRefinementAvailable: vi.fn(),
  useTextRefinementCallback: vi.fn(),
}));
vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: vi.fn(),
}));

const mockRefine = vi.fn();
const mockSetValues = vi.fn();

const VALUES: DeploymentCreationFormValues = {
  name: 'My app',
  description: 'Draft',
  iconUrl: '',
  version: '1.0.0',
  topics: [],
  otherLocales: [],
};

interface HookProps {
  isSaving?: boolean;
  description?: string;
  name?: string;
  topics?: string[];
}

const renderRefinement = () =>
  renderHook(
    ({
      isSaving = false,
      description = VALUES.description,
      name = VALUES.name,
      topics = VALUES.topics,
    }: HookProps) =>
      useApplicationDescriptionRefinement({
        metadata: {
          values: { ...VALUES, description, name, topics },
          setValues: mockSetValues,
        },
        isSaving,
        appId: 'applications/b/my-app__1.0.0',
        descriptionLabel: 'Description',
      }),
    { initialProps: {} as HookProps },
  );

describe('useApplicationDescriptionRefinement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useTextRefinementCallback).mockReturnValue(mockRefine);
    vi.mocked(useIsTextRefinementAvailable).mockReturnValue(true);
    mockRefine.mockResolvedValue('Refined');
  });

  it('gives no render function while refinement is unavailable', () => {
    vi.mocked(useTextRefinementCallback).mockReturnValue(undefined);
    vi.mocked(useIsTextRefinementAvailable).mockReturnValue(false);

    const { result } = renderRefinement();

    expect(result.current.renderRefinableDescription).toBeUndefined();
  });

  it('wraps the Description textarea in the refinement field when refinement is available', () => {
    const { result } = renderRefinement();

    render(
      <>
        {result.current.renderRefinableDescription?.(
          <textarea id="description" aria-label="Description" />,
          'description',
        )}
      </>,
    );

    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: TextRefinementI18nKeys.Action }),
    ).toBeTruthy();
  });

  it('disables the refinement while the editor saves', () => {
    const { result, rerender } = renderRefinement();
    expect(result.current.descriptionRefinement.canRefine).toBe(true);

    rerender({ isSaving: true });

    expect(result.current.descriptionRefinement.canRefine).toBe(false);
  });

  it('refines the current Description and writes the result back to the form', async () => {
    const { result, rerender } = renderRefinement();
    rerender({ description: 'Second draft' });

    await act(async () => result.current.descriptionRefinement.refine());

    expect(mockRefine).toHaveBeenCalledWith(
      'Second draft',
      expect.any(AbortSignal),
    );
    expect(mockSetValues).toHaveBeenCalledWith({ description: 'Refined' });
  });

  describe('generation on an empty Description', () => {
    beforeEach(() => {
      vi.mocked(generateDescription).mockResolvedValue('Generated');
    });

    it('generates from the current name and tags and writes the result to the form', async () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: '', name: 'Travel Helper', topics: ['travel'] });

      await act(async () => result.current.descriptionRefinement.refine());

      expect(generateDescription).toHaveBeenCalledWith(
        'application',
        'Travel Helper',
        ['travel'],
        'en',
        expect.any(AbortSignal),
      );
      expect(mockRefine).not.toHaveBeenCalled();
      expect(mockSetValues).toHaveBeenCalledWith({ description: 'Generated' });
    });

    it('writes only the Description so translated locale descriptions stay untouched', async () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: '' });

      await act(async () => result.current.descriptionRefinement.refine());

      expect(mockSetValues).toHaveBeenCalledOnce();
      expect(Object.keys(mockSetValues.mock.calls[0][0])).toEqual([
        'description',
      ]);
    });

    it('generates from the name of the latest render without renewing the action', async () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: '', name: 'First' });
      const before = result.current.descriptionRefinement.refine;
      rerender({ description: '', name: 'Second' });

      await act(async () => result.current.descriptionRefinement.refine());

      expect(result.current.descriptionRefinement.refine).toBe(before);
      expect(generateDescription).toHaveBeenCalledWith(
        'application',
        'Second',
        [],
        'en',
        expect.any(AbortSignal),
      );
    });

    it('is in generate mode on an empty Description, and a blank Name disables Generate', () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: '', name: '' });
      expect(result.current.descriptionRefinement.canRefine).toBe(false);
      expect(result.current.descriptionRefinement.isGenerateMode).toBe(true);

      render(
        <>
          {result.current.renderRefinableDescription?.(
            <textarea id="description" aria-label="Description" />,
            'description',
          )}
        </>,
      );

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }).disabled,
      ).toBe(true);
    });

    it('keeps Refine enabled for a filled Description with a blank Name', () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: 'Draft', name: '' });

      render(
        <>
          {result.current.renderRefinableDescription?.(
            <textarea id="description" aria-label="Description" />,
            'description',
          )}
        </>,
      );

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: TextRefinementI18nKeys.Action,
        }).disabled,
      ).toBe(false);
    });

    it('does not generate while refinement is unavailable', async () => {
      vi.mocked(useTextRefinementCallback).mockReturnValue(undefined);
      vi.mocked(useIsTextRefinementAvailable).mockReturnValue(false);
      const { result, rerender } = renderRefinement();
      rerender({ description: '' });

      await act(async () => result.current.descriptionRefinement.refine());

      expect(generateDescription).not.toHaveBeenCalled();
      expect(result.current.descriptionRefinement.canRefine).toBe(false);
    });

    it('keeps the generated text out of any save: the form only receives a value change', async () => {
      const { result, rerender } = renderRefinement();
      rerender({ description: '' });

      await act(async () => result.current.descriptionRefinement.refine());

      expect(mockSetValues).toHaveBeenCalledTimes(1);
    });
  });
});
