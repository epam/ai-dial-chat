import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  draftKeyToPanelConversationId,
  useConversationDraftStore,
} from '../useConversationDraftStore';

const userState = vi.hoisted(() => ({
  user: null as { sub: string } | null,
  isDraftsEnabled: true,
}));

vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: userState.user }),
}));
vi.mock('../../useUiFeature', () => ({
  useUiFeature: (feature: string) =>
    feature === 'conversation-drafts' && userState.isDraftsEnabled,
}));

const draft = { text: 'hello', skills: [], updatedAt: 1 };

describe('useConversationDraftStore', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    userState.user = { sub: 'alice' };
    userState.isDraftsEnabled = true;
  });

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('writes under a versioned, user-scoped sessionStorage key', () => {
    const { result } = renderHook(() => useConversationDraftStore());
    result.current?.write('conversations/bucket/a', draft);

    expect(
      window.sessionStorage.getItem('conversationDrafts:v2:alice'),
    ).toBeTruthy();
    expect(result.current?.read('/conversations/bucket/a')?.text).toBe('hello');
    expect(result.current?.read('bucket/a')?.text).toBe('hello');
  });

  it('keys a draft by the panel id, so encoded route, list and stored keys share it', () => {
    window.sessionStorage.setItem(
      'conversationDrafts:v2:alice',
      JSON.stringify({
        version: 1,
        drafts: { 'bucket/gpt-4o__My chat__r2': draft },
      }),
    );
    const { result } = renderHook(() => useConversationDraftStore());

    expect(result.current?.read('bucket/gpt-4o__My%20chat__r2')?.text).toBe(
      'hello',
    );
    expect(
      result.current?.read('conversations/bucket/gpt-4o__My%20chat__r2')?.text,
    ).toBe('hello');
  });

  it('keeps a literal escape in a name distinct from its decoded variant', () => {
    const { result } = renderHook(() => useConversationDraftStore());
    result.current?.write('bkt/gpt-4o__50%2525%20done%252FQ1__r1', draft);

    expect(
      result.current?.read(
        'conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1',
      )?.text,
    ).toBe('hello');
    expect(
      result.current?.read('bkt/gpt-4o__50%25%20done/Q1__r1'),
    ).toBeUndefined();
    expect(
      draftKeyToPanelConversationId('bkt/gpt-4o__50%25 done%2FQ1__r1'),
    ).toBe('bkt/gpt-4o__50%25 done%2FQ1__r1');
  });

  it('moves drafts from the pre-v2 key to their panel id once and empties the old key', () => {
    /* The old key held body ids, whose application segment stays encoded. */
    window.sessionStorage.setItem(
      'conversationDrafts:alice',
      JSON.stringify({
        version: 1,
        drafts: {
          'bucket/applications/app/My%20App__1.0.0__Hi__r1': draft,
          'bucket/gpt-4o__My chat__r2': { ...draft, text: 'plain' },
        },
      }),
    );
    const { result, unmount } = renderHook(() => useConversationDraftStore());

    expect(
      result.current?.read(
        'conversations/bucket/applications/app/My%20App__1.0.0__Hi__r1',
      )?.text,
    ).toBe('hello');
    expect(result.current?.read('bucket/gpt-4o__My%20chat__r2')?.text).toBe(
      'plain',
    );
    expect(result.current?.listIds?.()).toEqual(
      expect.arrayContaining([
        'bucket/applications/app/My App__1.0.0__Hi__r1',
        'bucket/gpt-4o__My chat__r2',
      ]),
    );
    expect(
      window.sessionStorage.getItem('conversationDrafts:alice'),
    ).toBeNull();

    unmount();
    result.current?.write('bucket/gpt-4o__My%20chat__r2', {
      ...draft,
      text: 'newer',
    });
    const { result: again } = renderHook(() => useConversationDraftStore());
    expect(again.current?.read('bucket/gpt-4o__My%20chat__r2')?.text).toBe(
      'newer',
    );
  });

  it('keeps another user from reading the drafts', () => {
    const { result, rerender } = renderHook(() => useConversationDraftStore());
    result.current?.write('bucket/a', draft);
    userState.user = { sub: 'bob' };
    rerender();

    expect(result.current?.read('bucket/a')).toBeUndefined();
  });

  it('returns undefined without a signed-in user', () => {
    userState.user = null;
    const { result } = renderHook(() => useConversationDraftStore());

    expect(result.current).toBeUndefined();
  });

  it('returns undefined and discards stored drafts when the conversation-drafts feature is off', () => {
    window.sessionStorage.setItem(
      'conversationDrafts:alice',
      JSON.stringify({
        version: 1,
        drafts: { 'bucket/a': draft },
      }),
    );
    userState.isDraftsEnabled = false;
    const { result } = renderHook(() => useConversationDraftStore());

    expect(result.current).toBeUndefined();
    expect(
      window.sessionStorage.getItem('conversationDrafts:alice'),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem('conversationDrafts:v2:alice'),
    ).toBeNull();
  });

  it('returns the same instance across rerenders for the same user', () => {
    const { result, rerender } = renderHook(() => useConversationDraftStore());
    const first = result.current;
    userState.user = { sub: 'alice' };
    rerender();

    expect(result.current).toBe(first);
  });

  it('notifies a subscriber of another hook instance for the same user', () => {
    const { result: first } = renderHook(() => useConversationDraftStore());
    const { result: second } = renderHook(() => useConversationDraftStore());
    const listener = vi.fn();
    const unsubscribe = second.current?.subscribe?.(listener);
    try {
      act(() => first.current?.write('conversations/bucket/a', draft));
      expect(listener).toHaveBeenCalledOnce();
      expect(second.current?.listIds?.()).toEqual(['bucket/a']);
      act(() =>
        first.current?.write('bucket/a', { ...draft, text: 'changed' }),
      );
      expect(listener).toHaveBeenCalledOnce();
    } finally {
      unsubscribe?.();
    }
  });
});
