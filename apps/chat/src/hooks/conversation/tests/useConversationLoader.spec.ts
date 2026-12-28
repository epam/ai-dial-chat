import type { Conversation } from '@epam/ai-dial-chat-shared';
import { renderHook, waitFor } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompletionMode } from '../../../server-api/chat-stream.api';
import { useConversationLoader } from '../useConversationLoader';

type LoaderParams = Parameters<typeof useConversationLoader>[0];

const ID = 'conversations/b/a';
const OTHER_ID = 'conversations/b/other';
const EXIT_ROUTE = '/';

const makeConversation = (
  id = ID,
  lastRole: 'user' | 'assistant' = 'assistant',
): Conversation =>
  ({
    id,
    name: 'Hello',
    model: { id: 'gpt-4o' },
    messages: [{ role: lastRole, content: 'hi', timestamp: 't' }],
  }) as Conversation;

const notFoundError = { response: { status: 404, json: vi.fn() } };

const mocks = {
  getConversation: vi.fn(),
  navigate: vi.fn(),
  showErrorNotification: vi.fn(),
  removeConversationFromList: vi.fn(),
  updateConversationTitle: vi.fn(),
  restoreSelectedItemId: vi.fn((id: string) => id),
  resumeIfAwaitingGeneration: vi.fn(),
  getGeneration: vi.fn(),
  restoreToolsForLoadedConversation: vi.fn(),
  restoreOrchestratorModelForLoadedConversation: vi.fn(),
  setConversation: vi.fn(),
  setIsFetching: vi.fn(),
  setLoadedConversationId: vi.fn(),
};

const t = ((key: string) => key) as unknown as TFunction;

const buildParams = (overrides: Partial<LoaderParams> = {}): LoaderParams => ({
  conversationId: ID,
  prefetchedConversation: null,
  pathname: `/conversations/${ID}`,
  search: '',
  navigate: mocks.navigate,
  t,
  showErrorNotification: mocks.showErrorNotification,
  getConversation: mocks.getConversation,
  getExitRoute: () => EXIT_ROUTE,
  notFoundMessageKey: undefined,
  updateConversationTitle: mocks.updateConversationTitle,
  removeConversationFromList: mocks.removeConversationFromList,
  restoreSelectedItemId: mocks.restoreSelectedItemId,
  deployments: [],
  schemas: [],
  startStream: vi.fn(),
  resumeIfAwaitingGeneration: mocks.resumeIfAwaitingGeneration,
  restoreBufferedGeneration: (_id, conversation) => conversation,
  getGeneration: mocks.getGeneration,
  restoreToolsForLoadedConversation: mocks.restoreToolsForLoadedConversation,
  restoreOrchestratorModelForLoadedConversation:
    mocks.restoreOrchestratorModelForLoadedConversation,
  setConversation: mocks.setConversation,
  setIsFetching: mocks.setIsFetching,
  setLoadedConversationId: mocks.setLoadedConversationId,
  conversationRef: { current: null },
  ...overrides,
});

const renderLoader = (overrides: Partial<LoaderParams> = {}) =>
  renderHook((params: LoaderParams) => useConversationLoader(params), {
    initialProps: buildParams(overrides),
  });

describe('useConversationLoader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getConversation.mockImplementation(async (id: string) =>
      makeConversation(id),
    );
  });

  it('loads the conversation and counts it as loaded', async () => {
    renderLoader();

    await waitFor(() =>
      expect(mocks.setLoadedConversationId).toHaveBeenCalledWith(ID),
    );
    expect(mocks.getConversation).toHaveBeenCalledWith(ID, expect.any(Object));
    expect(mocks.setConversation).toHaveBeenCalledWith(makeConversation());
    expect(mocks.restoreToolsForLoadedConversation).toHaveBeenCalledWith(
      ID,
      makeConversation().messages,
      expect.any(String),
    );
    expect(mocks.setIsFetching).toHaveBeenLastCalledWith(false);
  });

  it('falls back to model.id when assistantModelId is an empty string', async () => {
    const conversation = {
      ...makeConversation(),
      assistantModelId: '',
    } as Conversation;
    mocks.getConversation.mockResolvedValueOnce(conversation);

    renderLoader();

    await waitFor(() =>
      expect(mocks.restoreSelectedItemId).toHaveBeenCalledWith('gpt-4o'),
    );
  });

  it('reloads only for a new conversationId, not for a new startStream', async () => {
    const { rerender } = renderLoader();
    await waitFor(() => expect(mocks.getConversation).toHaveBeenCalledOnce());

    rerender(buildParams({ startStream: vi.fn() }));
    rerender(buildParams({ conversationId: OTHER_ID }));

    await waitFor(() =>
      expect(mocks.getConversation).toHaveBeenLastCalledWith(
        OTHER_ID,
        expect.any(Object),
      ),
    );
    expect(mocks.getConversation).toHaveBeenCalledTimes(2);
  });

  it('aborts a superseded load and ignores its late response', async () => {
    let resolveFirst: (value: Conversation) => void = () => undefined;
    mocks.getConversation.mockImplementationOnce(
      () =>
        new Promise<Conversation>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const { rerender } = renderLoader();
    const firstSignal = mocks.getConversation.mock.calls[0][1] as AbortSignal;

    rerender(buildParams({ conversationId: OTHER_ID }));
    resolveFirst(makeConversation());

    await waitFor(() =>
      expect(mocks.setLoadedConversationId).toHaveBeenCalledWith(OTHER_ID),
    );
    expect(firstSignal.aborted).toBe(true);
    expect(mocks.setLoadedConversationId).not.toHaveBeenCalledWith(ID);
  });

  it('removes a conversation the backend no longer has and leaves to the exit route', async () => {
    mocks.getConversation.mockRejectedValueOnce(notFoundError);

    renderLoader();

    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith(EXIT_ROUTE),
    );
    expect(mocks.removeConversationFromList).toHaveBeenCalledWith(ID);
    expect(mocks.showErrorNotification).toHaveBeenCalledOnce();
  });

  it('continues a conversation that awaits its reply once per path', async () => {
    const startStream = vi.fn();
    mocks.getConversation.mockResolvedValue(makeConversation(ID, 'user'));
    const { rerender } = renderLoader({ startStream });
    await waitFor(() => expect(startStream).toHaveBeenCalledOnce());

    rerender(buildParams({ startStream, conversationId: OTHER_ID }));
    await waitFor(() => expect(mocks.getConversation).toHaveBeenCalledTimes(2));
    rerender(buildParams({ startStream, conversationId: ID }));
    await waitFor(() => expect(mocks.getConversation).toHaveBeenCalledTimes(3));

    expect(startStream).toHaveBeenCalledTimes(2);
    expect(startStream.mock.calls.map(([id]) => id)).toEqual([ID, OTHER_ID]);
    expect(startStream).toHaveBeenCalledWith(
      ID,
      'hi',
      1,
      'gpt-4o',
      undefined,
      expect.any(String),
      CompletionMode.ContinueLastUser,
      { resumeOnConflict: true },
    );
  });

  it('never continues a conversation a custom viewer drives', async () => {
    const startStream = vi.fn();
    mocks.getConversation.mockResolvedValue(makeConversation(ID, 'user'));
    renderLoader({
      startStream,
      deployments: [
        {
          id: 'gpt-4o',
          displayName: 'Explorer',
          type: 'application',
          viewerUrl: 'https://viewer.example.com/',
        },
      ] as unknown as LoaderParams['deployments'],
    });

    await waitFor(() =>
      expect(mocks.setLoadedConversationId).toHaveBeenCalledWith(ID),
    );
    expect(startStream).not.toHaveBeenCalled();
    expect(mocks.restoreToolsForLoadedConversation).not.toHaveBeenCalled();
  });

  it('clears the router state of a just-created conversation once per id', async () => {
    const prefetchedConversation = makeConversation();
    const { rerender } = renderLoader({ prefetchedConversation });

    rerender(buildParams({ prefetchedConversation }));

    expect(mocks.navigate).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith(`/conversations/${ID}`, {
      replace: true,
      state: null,
    });
    expect(mocks.getConversation).not.toHaveBeenCalled();
  });

  it('clears the loading state when there is no conversation to load', () => {
    renderLoader({ conversationId: undefined });

    expect(mocks.setIsFetching).toHaveBeenCalledWith(false);
    expect(mocks.getConversation).not.toHaveBeenCalled();
  });
});
