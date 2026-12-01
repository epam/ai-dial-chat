import type { Conversation } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversationDisplayNameWatch } from '../useConversationDisplayNameWatch';

const ID = 'conversations/b/a';

/* Two non-status messages and no LLM name yet: the watch applies. */
const makeAwaitingName = (messageCount = 2): Conversation =>
  ({
    id: ID,
    name: 'New conversation',
    model: { id: 'gpt-4o' },
    messages: Array.from({ length: messageCount }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `m${index}`,
    })),
  }) as Conversation;

interface HookProps {
  conversation: Conversation | null;
  conversationId?: string;
  isOpenConversationLoaded?: boolean;
}

const stopWatch = vi.fn();
const watchForDisplayNameUpdate = vi.fn(
  (_id: string, _name: string, _onUpdated: (title: string) => void) =>
    stopWatch,
);

/* Owns the page state the hook writes, so the title update is observable. */
const renderWatch = (initialProps: HookProps) =>
  renderHook(
    (props: HookProps) => {
      const [conversation, setConversation] = useState(props.conversation);
      const conversationRef = useRef<Conversation | null>(props.conversation);
      useConversationDisplayNameWatch({
        conversationId: 'conversationId' in props ? props.conversationId : ID,
        conversation: props.conversation,
        isOpenConversationLoaded: props.isOpenConversationLoaded ?? true,
        watchForDisplayNameUpdate,
        setConversation,
        conversationRef,
      });
      return { conversation, conversationRef };
    },
    { initialProps },
  );

const getOnUpdated = () => watchForDisplayNameUpdate.mock.calls[0][2];

describe('useConversationDisplayNameWatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not watch a conversation that already has its LLM name', () => {
    renderWatch({
      conversation: {
        ...makeAwaitingName(),
        llmNamingDone: true,
      } as Conversation,
    });

    expect(watchForDisplayNameUpdate).not.toHaveBeenCalled();
  });

  it('does not watch a conversation with a single message', () => {
    renderWatch({ conversation: makeAwaitingName(1) });

    expect(watchForDisplayNameUpdate).not.toHaveBeenCalled();
  });

  it('starts one watch per conversation id and message count', () => {
    const conversation = makeAwaitingName();
    const { rerender } = renderWatch({ conversation });

    rerender({ conversation: { ...conversation } });

    expect(watchForDisplayNameUpdate).toHaveBeenCalledOnce();
    expect(watchForDisplayNameUpdate).toHaveBeenCalledWith(
      ID,
      'New conversation',
      expect.any(Function),
    );
  });

  it('applies the title to the state and the ref', () => {
    const { result } = renderWatch({ conversation: makeAwaitingName() });

    act(() => getOnUpdated()('Trip plan'));

    expect(result.current.conversation).toMatchObject({
      name: 'Trip plan',
      llmNamingDone: true,
    });
    expect(result.current.conversationRef.current).toMatchObject({
      name: 'Trip plan',
      llmNamingDone: true,
    });
  });

  it('stops the previous watch when the message count changes', () => {
    const { rerender } = renderWatch({ conversation: makeAwaitingName(2) });

    rerender({ conversation: makeAwaitingName(4) });

    expect(stopWatch).toHaveBeenCalledOnce();
    expect(watchForDisplayNameUpdate).toHaveBeenCalledTimes(2);
  });

  it('waits until the conversation has finished loading for the route', () => {
    const conversation = makeAwaitingName();
    const { rerender } = renderWatch({
      conversation,
      isOpenConversationLoaded: false,
    });
    expect(watchForDisplayNameUpdate).not.toHaveBeenCalled();

    rerender({ conversation, isOpenConversationLoaded: true });

    expect(watchForDisplayNameUpdate).toHaveBeenCalledOnce();
  });

  it('never watches the next id with the previous conversation on a route switch', () => {
    const OTHER_ID = 'conversations/b/other';
    const previous = makeAwaitingName();
    const { rerender } = renderWatch({ conversation: previous });

    /* The first commit after the route switch still shows the previous conversation. */
    rerender({
      conversation: previous,
      conversationId: OTHER_ID,
      isOpenConversationLoaded: false,
    });
    expect(stopWatch).toHaveBeenCalledOnce();
    expect(watchForDisplayNameUpdate).toHaveBeenCalledOnce();

    rerender({
      conversation: { ...makeAwaitingName(), id: OTHER_ID, name: 'Other' },
      conversationId: OTHER_ID,
    });

    expect(watchForDisplayNameUpdate).toHaveBeenCalledTimes(2);
    expect(watchForDisplayNameUpdate).toHaveBeenLastCalledWith(
      OTHER_ID,
      'Other',
      expect.any(Function),
    );
  });

  it('stops the running watch on unmount', () => {
    const { unmount } = renderWatch({ conversation: makeAwaitingName() });

    unmount();

    expect(stopWatch).toHaveBeenCalledOnce();
  });
});
