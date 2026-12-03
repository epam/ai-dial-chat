import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TextRefinementI18nKeys } from '../../../constants/translation-keys';
import { useTextRefinementCallback } from '../../useTextRefinementCallback';
import { useApplicationDescriptionRefinement } from '../useApplicationDescriptionRefinement';

vi.mock('../../useTextRefinementCallback', () => ({
  useTextRefinementCallback: vi.fn(),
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
}

const renderRefinement = () =>
  renderHook(
    ({ isSaving = false, description = VALUES.description }: HookProps) =>
      useApplicationDescriptionRefinement({
        metadata: {
          values: { ...VALUES, description },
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
    mockRefine.mockResolvedValue('Refined');
  });

  it('gives no render function while refinement is unavailable', () => {
    vi.mocked(useTextRefinementCallback).mockReturnValue(undefined);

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
});
