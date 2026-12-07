import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  TextRefinementCallback,
  TextRefinementState,
  useTextRefinement,
} from '../useTextRefinement';

const deferred = () => {
  let resolve!: (value: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const controlled = (
  callback: TextRefinementCallback | undefined,
  initialValue = '  Original\n',
) =>
  renderHook(
    ({
      onRefine,
      resetKey,
      disabled,
    }: {
      onRefine?: TextRefinementCallback;
      resetKey: number;
      disabled: boolean;
    }) => {
      const [value, setValue] = useState(initialValue);
      const refinement = useTextRefinement({
        value,
        onChange: setValue,
        onRefine,
        resetKey,
        disabled,
      });
      return { value, setValue, ...refinement };
    },
    { initialProps: { onRefine: callback, resetKey: 1, disabled: false } },
  );

describe('useTextRefinement', () => {
  it('acknowledges controlled results and restores exact whitespace with Undo', async () => {
    const { result } = controlled(vi.fn(async () => 'Refined'));
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.value).toBe('Refined');
    expect(result.current.state).toBe(TextRefinementState.Success);
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(result.current.value).toBe('  Original\n');
    expect(result.current.canUndo).toBe(false);
    expect(result.current.state).toBe(TextRefinementState.Restored);
  });
  it('preserves the first baseline across repeat refinement, unchanged output and failed retries', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce('B')
      .mockResolvedValueOnce('C')
      .mockResolvedValueOnce('C')
      .mockRejectedValueOnce(new Error('unavailable'));
    const { result } = controlled(callback, 'A');
    for (let i = 0; i < 4; i++)
      await act(async () => {
        await result.current.refine();
      });
    expect(result.current.value).toBe('C');
    expect(result.current.state).toBe(TextRefinementState.Error);
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(result.current.value).toBe('A');
  });
  it('regenerates from the original draft and keeps it as the Undo baseline', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce('B')
      .mockResolvedValueOnce('C');
    const { result } = controlled(callback, 'A');
    await act(async () => {
      await result.current.refine();
    });
    await act(async () => {
      await result.current.refine();
    });
    expect(callback.mock.calls.map(([value]) => value)).toEqual(['A', 'A']);
    expect(result.current.value).toBe('C');
    act(() => result.current.undo());
    expect(result.current.value).toBe('A');
  });
  it('keeps the refined text and the baseline when regenerating fails', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce('B')
      .mockRejectedValueOnce(new Error('unavailable'));
    const { result } = controlled(callback, 'A');
    for (let i = 0; i < 2; i++)
      await act(async () => {
        await result.current.refine();
      });
    expect(result.current.value).toBe('B');
    expect(result.current.state).toBe(TextRefinementState.Error);
    expect(result.current.canUndo).toBe(true);
  });
  it('refines the edited text after a manual edit drops the baseline', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce('B')
      .mockResolvedValueOnce('D');
    const { result } = controlled(callback, 'A');
    await act(async () => {
      await result.current.refine();
    });
    act(() => result.current.setValue('B edited'));
    expect(result.current.canUndo).toBe(false);
    await act(async () => {
      await result.current.refine();
    });
    expect(callback).toHaveBeenLastCalledWith('B edited', expect.anything());
  });
  it('makes no write and creates no Undo for identical text', async () => {
    const onChange = vi.fn();
    const { result } = renderHook(() =>
      useTextRefinement({
        value: 'A',
        onChange,
        onRefine: async (text) => text,
      }),
    );
    await act(async () => {
      await result.current.refine();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.canUndo).toBe(false);
    expect(result.current.state).toBe(TextRefinementState.Unchanged);
  });
  it('invalidates Undo on manual editing and starts the next baseline at that edit', async () => {
    const { result } = controlled(async () => 'B', 'A');
    await act(async () => {
      await result.current.refine();
    });
    act(() => result.current.setValue('Edited'));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.state).toBe(TextRefinementState.Idle);
    await act(async () => {
      await result.current.refine();
    });
    act(() => result.current.undo());
    expect(result.current.value).toBe('Edited');
  });
  it.each(['', ' \n'])('disables blank input %j', async (value) => {
    const callback = vi.fn();
    const { result } = controlled(callback, value);
    expect(result.current.canRefine).toBe(false);
    await act(async () => {
      await result.current.refine();
    });
    expect(callback).not.toHaveBeenCalled();
  });
  it('treats whitespace output as a recoverable failure', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce(' \n')
      .mockResolvedValueOnce('B');
    const { result } = controlled(callback, 'A');
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.state).toBe(TextRefinementState.Error);
    expect(result.current.value).toBe('A');
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.value).toBe('B');
  });
  it('ignores rapid duplicate activations synchronously', async () => {
    const pending = deferred();
    const callback = vi.fn<TextRefinementCallback>(() => pending.promise);
    const { result } = controlled(callback);
    act(() => {
      result.current.refine();
      result.current.refine();
    });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(result.current.isPending).toBe(true);
    await act(async () => pending.resolve('B'));
  });
  it('keeps independent instances and their baselines separate', async () => {
    const { result: first } = controlled(async () => 'B', 'A');
    const { result: second } = controlled(async () => 'Y', 'X');
    await act(async () => {
      await first.current.refine();
      await second.current.refine();
    });
    act(() => first.current.undo());
    expect(first.current.value).toBe('A');
    expect(second.current.value).toBe('Y');
    expect(second.current.canUndo).toBe(true);
  });
  it('does not cancel on callback identity changes', async () => {
    const pending = deferred();
    let signal!: AbortSignal;
    const callback: TextRefinementCallback = (_value, received) => {
      signal = received;
      return pending.promise;
    };
    const { result, rerender } = controlled(callback, 'A');
    act(() => {
      result.current.refine();
    });
    rerender({ onRefine: async () => 'Other', resetKey: 1, disabled: false });
    expect(signal.aborted).toBe(false);
    await act(async () => pending.resolve('B'));
    expect(result.current.value).toBe('B');
    expect(result.current.canUndo).toBe(true);
  });
  it.each([
    'replacement',
    'reset',
    'identity',
    'removed',
    'disabled',
    'unmount',
  ])(
    'suppresses late results after %s even if the host ignores abort',
    async (action) => {
      const pending = deferred();
      const callback = vi.fn<TextRefinementCallback>(() => pending.promise);
      const { result, rerender, unmount } = controlled(callback, 'A');
      act(() => {
        result.current.refine();
      });
      const signal = callback.mock.calls[0][1];
      act(() => {
        if (action === 'replacement') result.current.setValue('New draft');
        if (action === 'reset') result.current.reset();
        if (action === 'unmount') unmount();
      });
      if (action === 'identity')
        rerender({ onRefine: callback, resetKey: 2, disabled: false });
      if (action === 'removed')
        rerender({ onRefine: undefined, resetKey: 1, disabled: false });
      if (action === 'disabled')
        rerender({ onRefine: callback, resetKey: 1, disabled: true });
      expect(signal.aborted).toBe(true);
      await act(async () => pending.resolve('Late result'));
      expect(result.current.value).toBe(
        action === 'replacement' ? 'New draft' : 'A',
      );
      expect(result.current.canUndo).toBe(false);
    },
  );
  it('silently ignores aborted rejections and stale errors after reset', async () => {
    const pending = deferred();
    const { result } = controlled(() => pending.promise);
    act(() => {
      result.current.refine();
      result.current.reset();
    });
    await act(async () => pending.reject(new Error('late failure')));
    expect(result.current.state).toBe(TextRefinementState.Idle);
    const { result: aborted } = controlled(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    await act(async () => {
      await aborted.current.refine();
    });
    expect(aborted.current.state).toBe(TextRefinementState.Idle);
  });
});

describe('useTextRefinement with allowEmptyValue', () => {
  const generating = (
    callback: TextRefinementCallback | undefined,
    { allowEmptyValue = true, initialValue = '' } = {},
  ) =>
    renderHook(
      ({ onRefine }: { onRefine?: TextRefinementCallback }) => {
        const [value, setValue] = useState(initialValue);
        const refinement = useTextRefinement({
          value,
          onChange: setValue,
          onRefine,
          allowEmptyValue,
        });
        return { value, setValue, ...refinement };
      },
      { initialProps: { onRefine: callback } },
    );

  it('enables the action on an empty field and calls the callback with the empty value', async () => {
    const callback = vi.fn(async () => 'Generated');
    const { result } = generating(callback);
    expect(result.current.canRefine).toBe(true);
    expect(result.current.isGenerateMode).toBe(true);
    await act(async () => {
      await result.current.refine();
    });
    expect(callback).toHaveBeenCalledWith('', expect.any(AbortSignal));
    expect(result.current.value).toBe('Generated');
    expect(result.current.state).toBe(TextRefinementState.Success);
  });

  it('treats a whitespace-only value as empty', async () => {
    const callback = vi.fn(async () => 'Generated');
    const { result } = generating(callback, { initialValue: '  \n' });
    expect(result.current.isGenerateMode).toBe(true);
    await act(async () => {
      await result.current.refine();
    });
    expect(callback).toHaveBeenCalledWith('  \n', expect.any(AbortSignal));
  });

  it('keeps the action disabled and sends nothing for an empty field by default', async () => {
    const callback = vi.fn(async () => 'Generated');
    const { result } = generating(callback, { allowEmptyValue: false });
    expect(result.current.canRefine).toBe(false);
    expect(result.current.isGenerateMode).toBe(false);
    await act(async () => {
      await result.current.refine();
    });
    expect(callback).not.toHaveBeenCalled();
    expect(result.current.state).toBe(TextRefinementState.Idle);
  });

  it('is not in generate mode while the field has text and no baseline', () => {
    const { result } = generating(vi.fn(), { initialValue: 'Text' });
    expect(result.current.canRefine).toBe(true);
    expect(result.current.isGenerateMode).toBe(false);
  });

  it('stays in generate mode after a result and returns the empty value with Restore original', async () => {
    const { result } = generating(vi.fn(async () => 'Generated'));
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.isGenerateMode).toBe(true);
    act(() => result.current.undo());
    expect(result.current.value).toBe('');
    expect(result.current.state).toBe(TextRefinementState.Restored);
    expect(result.current.isGenerateMode).toBe(true);
  });

  it('calls the callback with the empty value again on Regenerate', async () => {
    const callback = vi
      .fn()
      .mockResolvedValueOnce('First')
      .mockResolvedValueOnce('Second');
    const { result } = generating(callback);
    for (let i = 0; i < 2; i++)
      await act(async () => {
        await result.current.refine();
      });
    expect(callback.mock.calls.map(([value]) => value)).toEqual(['', '']);
    expect(result.current.value).toBe('Second');
    act(() => result.current.undo());
    expect(result.current.value).toBe('');
  });

  it('fails a blank result and keeps the field empty', async () => {
    const { result } = generating(vi.fn(async () => '   '));
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.state).toBe(TextRefinementState.Error);
    expect(result.current.isGenerateRequest).toBe(true);
    expect(result.current.value).toBe('');
    expect(result.current.canUndo).toBe(false);
  });

  it('marks a request made on a filled field as a refinement', async () => {
    const { result } = generating(
      vi.fn(async () => {
        throw new Error('unavailable');
      }),
      { initialValue: 'Text' },
    );
    await act(async () => {
      await result.current.refine();
    });
    expect(result.current.state).toBe(TextRefinementState.Error);
    expect(result.current.isGenerateRequest).toBe(false);
  });

  it('keeps the one-pending rule', async () => {
    const pending = deferred();
    const callback = vi.fn(() => pending.promise);
    const { result } = generating(callback);
    act(() => {
      void result.current.refine();
      void result.current.refine();
    });
    expect(callback).toHaveBeenCalledOnce();
    expect(result.current.isPending).toBe(true);
    expect(result.current.canRefine).toBe(false);
    await act(async () => pending.resolve('Generated'));
  });

  it('aborts and drops a late result when the user types', async () => {
    const pending = deferred();
    const { result } = generating(() => pending.promise);
    act(() => {
      void result.current.refine();
    });
    act(() => result.current.setValue('Typed'));
    await act(async () => pending.resolve('Late'));
    expect(result.current.value).toBe('Typed');
    expect(result.current.canUndo).toBe(false);
  });
});
