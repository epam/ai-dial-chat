import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePendingComposerInput } from '../usePendingComposerInput';

const renderInput = (isConversationViewShown = false) =>
  renderHook(
    (props: { isConversationViewShown: boolean }) =>
      usePendingComposerInput(props),
    { initialProps: { isConversationViewShown } },
  );

describe('usePendingComposerInput', () => {
  it('starts with nothing pending', () => {
    const { result } = renderInput();

    expect(result.current.pendingInputContent).toEqual({
      revision: 0,
      value: '',
      isPending: false,
    });
    expect(result.current.pendingInputInsertion).toEqual({
      revision: 0,
      text: '',
    });
  });

  it('bumps the revision on every content hand-off', () => {
    const { result } = renderInput();

    act(() => result.current.handleSetPendingInputContent('first'));
    act(() => result.current.handleSetPendingInputContent('second'));

    expect(result.current.pendingInputContent).toEqual({
      revision: 2,
      value: 'second',
      isPending: true,
    });
  });

  it('keeps the content pending until the view is shown, then spends it', () => {
    const { result, rerender } = renderInput(false);

    act(() => result.current.handleSetPendingInputContent('hello'));
    expect(result.current.pendingInputContent.isPending).toBe(true);

    rerender({ isConversationViewShown: true });

    expect(result.current.pendingInputContent).toEqual({
      revision: 1,
      value: 'hello',
      isPending: false,
    });
  });

  it('inserts text without touching the pending content', () => {
    const { result } = renderInput();

    act(() => result.current.handleInsertText('prompt'));

    expect(result.current.pendingInputInsertion).toEqual({
      revision: 1,
      text: 'prompt',
    });
    expect(result.current.pendingInputContent.revision).toBe(0);
  });

  it('keeps both handlers stable across renders', () => {
    const { result, rerender } = renderInput();
    const { handleSetPendingInputContent, handleInsertText } = result.current;

    act(() => result.current.handleSetPendingInputContent('x'));
    rerender({ isConversationViewShown: true });

    expect(result.current.handleSetPendingInputContent).toBe(
      handleSetPendingInputContent,
    );
    expect(result.current.handleInsertText).toBe(handleInsertText);
  });
});
