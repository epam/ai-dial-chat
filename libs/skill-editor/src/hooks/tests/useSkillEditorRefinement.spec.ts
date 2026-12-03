import { TextRefinementState } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  type UseSkillEditorRefinementOptions,
  useSkillEditorRefinement,
} from '../useSkillEditorRefinement';

const values = {
  name: 'skill',
  description: 'Original description',
  instructions: 'Original instructions',
};
const initialValues = { ...values };

const deferred = () => {
  let resolve!: (text: string) => void;
  const promise = new Promise<string>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
};

const renderRefinement = (
  options?: Partial<UseSkillEditorRefinementOptions>,
) => {
  const initialProps: UseSkillEditorRefinementOptions = {
    values,
    updateValues: vi.fn(),
    initialValues,
    onRefineDescription: undefined,
    onRefineInstructions: undefined,
    isSubmitting: false,
    isLoading: false,
    hasLoadError: false,
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    onBack: vi.fn(),
    ...options,
  };
  return renderHook(
    (props: UseSkillEditorRefinementOptions) => useSkillEditorRefinement(props),
    { initialProps },
  );
};

describe('useSkillEditorRefinement', () => {
  it('offers no refinement without the host callbacks', () => {
    const { result } = renderRefinement();

    expect(result.current.descriptionRefinement.canRefine).toBe(false);
    expect(result.current.instructionsRefinement.canRefine).toBe(false);
    expect(result.current.isRefining).toBe(false);
  });

  it('rejects a second field while one refinement is in flight and blocks submit until it settles', async () => {
    const pending = deferred();
    const onRefineDescription = vi.fn(() => pending.promise);
    const onRefineInstructions = vi.fn(async () => 'Other');
    const onSubmit = vi.fn();
    const { result } = renderRefinement({
      onRefineDescription,
      onRefineInstructions,
      onSubmit,
    });

    act(() => {
      void result.current.descriptionRefinement.refine();
    });
    expect(result.current.isRefining).toBe(true);

    await act(async () => {
      await result.current.instructionsRefinement.refine();
    });
    expect(onRefineInstructions).not.toHaveBeenCalled();
    expect(result.current.instructionsRefinement.state).toBe(
      TextRefinementState.Idle,
    );

    act(() => result.current.handleSubmit());
    expect(onSubmit).not.toHaveBeenCalled();

    await act(async () => pending.resolve('Refined'));
    expect(result.current.isRefining).toBe(false);

    act(() => result.current.handleSubmit());
    expect(onSubmit).toHaveBeenCalledWith(values);
  });

  it.each([
    ['submitting', { isSubmitting: true }],
    ['loading', { isLoading: true }],
    ['after a load error', { hasLoadError: true }],
  ])('does not submit while %s', (_name, flags) => {
    const onSubmit = vi.fn();
    const { result } = renderRefinement({ onSubmit, ...flags });

    act(() => result.current.handleSubmit());

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each(['handleCancel', 'handleBack'] as const)(
    '%s aborts the refinement in flight before calling the host',
    async (handler) => {
      const pending = deferred();
      let signal: AbortSignal | undefined;
      const onRefineDescription = vi.fn(
        (_value: string, refineSignal: AbortSignal) => {
          signal = refineSignal;
          return pending.promise;
        },
      );
      const abortedWhenCalled = vi.fn(() => signal?.aborted);
      const { result } = renderRefinement({
        onRefineDescription,
        onCancel: abortedWhenCalled,
        onBack: abortedWhenCalled,
      });
      act(() => {
        void result.current.descriptionRefinement.refine();
      });

      act(() => result.current[handler]());

      expect(abortedWhenCalled).toHaveBeenCalledOnce();
      expect(abortedWhenCalled).toHaveReturnedWith(true);
      await act(async () => pending.resolve('Late'));
    },
  );

  it('applies an accepted refinement through updateValues', async () => {
    const updateValues = vi.fn();
    const { result } = renderRefinement({
      updateValues,
      onRefineInstructions: async () => 'Refined instructions',
    });

    await act(async () => {
      await result.current.instructionsRefinement.refine();
    });

    expect(updateValues).toHaveBeenCalledWith({
      instructions: 'Refined instructions',
    });
  });
});
