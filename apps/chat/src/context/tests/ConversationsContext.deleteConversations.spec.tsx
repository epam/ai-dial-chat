import {
  ConversationDeletionFailureDtoCodeEnum,
  type ConversationDeletionResultDto,
} from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as conversationsApi from '../../server-api/conversations.api';
import * as userConfigApi from '../../server-api/user-config.api';
import { AuthStatus } from '../../types/auth-status';
import { toPanelConversationId } from '../../utils/conversation-id-match';
import {
  ConversationsProvider,
  useConversations,
} from '../ConversationsContext';
import { useAppConfig as mockUseAppConfig } from './app-config-context-mock';

vi.mock('../../server-api/conversations.api');
vi.mock('../../server-api/user-config.api');
vi.mock('../UserConfigContext', () => ({
  useUserConfig: () => ({ setPinnedConversation: vi.fn() }),
}));
vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));
vi.mock('../AppConfigContext', async () => import('./app-config-context-mock'));
vi.mock('../auth/UserContext', () => ({
  useUser: () => ({
    status: AuthStatus.Authenticated,
    user: { sub: 'user-1', bucket: undefined },
  }),
}));
vi.mock('../ThemeContext', () => ({
  useTheme: () => ({ setTheme: vi.fn() }),
}));
vi.mock('../UiFeaturesContext', () => ({
  useUiFeatures: () => ({
    isEnabled: () => true,
    enabledFeatures: new Set(),
    applyOverlayOverride: vi.fn(),
  }),
}));

const mockListConversations = vi.mocked(conversationsApi.listConversations);
const mockDeleteConversations = vi.mocked(conversationsApi.deleteConversations);

const toListItem = (id: string) => ({
  id,
  title: id,
  isPinned: false,
  updatedAt: 0,
  sharedWithMe: false,
  publishedWithMe: false,
  isReadonly: false,
  isScheduledTask: false,
});

const resourceIds = ['one', 'two', 'three'].map(
  (name) => `conversations/bucket/${name}`,
);

const okResult = (ids: string[]): ConversationDeletionResultDto => ({
  requested: ids.length,
  deleted: ids.length,
  alreadyAbsent: 0,
  failed: [],
});

const renderProvider = async () => {
  const view = renderHook(() => useConversations(), {
    wrapper: ConversationsProvider,
  });
  await waitFor(() =>
    expect(view.result.current.conversations).toHaveLength(resourceIds.length),
  );
  return view;
};

describe('ConversationsContext — deleteConversations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAppConfig.mockReturnValue({
      config: { overlayAllowedOrigins: [] },
    });
    vi.mocked(userConfigApi.pinConversation).mockResolvedValue(undefined);
    mockListConversations.mockResolvedValue({
      items: resourceIds.map(toListItem),
    });
    mockDeleteConversations.mockImplementation(async (ids) => okResult(ids));
  });

  it('sends the listed conversation ids to the wrapper unchanged', async () => {
    const { result } = await renderProvider();

    await act(async () => {
      await result.current.deleteConversations(resourceIds);
    });

    expect(mockDeleteConversations).toHaveBeenCalledOnce();
    expect(mockDeleteConversations).toHaveBeenCalledWith(resourceIds);
  });

  it('deduplicates the ids and sends 230 of them as three batches, one after another', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    mockDeleteConversations.mockImplementation(async (ids) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return okResult(ids);
    });
    const ids = Array.from({ length: 230 }, (_, index) => `c${index}`);
    const { result } = await renderProvider();

    let merged: ConversationDeletionResultDto | undefined;
    await act(async () => {
      merged = await result.current.deleteConversations([...ids, ...ids]);
    });

    expect(
      mockDeleteConversations.mock.calls.map(([batch]) => batch.length),
    ).toEqual([100, 100, 30]);
    expect(maxInFlight).toBe(1);
    expect(merged).toEqual(okResult(ids));
  });

  it('merges the batch results, counting a batch whose request threw as failed', async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `c${index}`);
    mockDeleteConversations
      .mockResolvedValueOnce({
        requested: 100,
        deleted: 99,
        alreadyAbsent: 0,
        failed: [
          {
            id: 'c7',
            code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
          },
        ],
      })
      .mockRejectedValueOnce(new Error('network down'));
    const { result } = await renderProvider();

    let merged: ConversationDeletionResultDto | undefined;
    await act(async () => {
      merged = await result.current.deleteConversations(ids);
    });

    expect(merged?.requested).toBe(150);
    expect(merged?.deleted).toBe(99);
    expect(merged?.failed).toHaveLength(51);
    expect(merged?.failed[0]).toEqual({
      id: 'c7',
      code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
    });
    expect(merged?.failed.at(-1)?.code).toBe(
      ConversationDeletionFailureDtoCodeEnum.Unknown,
    );
  });

  it('refreshes the list after a deletion that removed something', async () => {
    const { result } = await renderProvider();
    mockListConversations.mockResolvedValueOnce({
      items: [toListItem(resourceIds[2])],
    });

    await act(async () => {
      await result.current.deleteConversations(resourceIds.slice(0, 2));
    });

    expect(mockListConversations).toHaveBeenCalledTimes(2);
    expect(result.current.conversations.map(({ id }) => id)).toEqual([
      resourceIds[2],
    ]);
  });

  it('drops the deleted rows from the list even when the refresh fails', async () => {
    const { result } = await renderProvider();
    mockListConversations.mockRejectedValueOnce(new Error('network'));

    await act(async () => {
      await result.current.deleteConversations(resourceIds.slice(0, 2));
    });

    expect(mockListConversations).toHaveBeenCalledTimes(2);
    expect(result.current.conversations.map(({ id }) => id)).toEqual([
      resourceIds[2],
    ]);
  });

  it('keeps the rows that failed to delete when the refresh fails', async () => {
    mockDeleteConversations.mockResolvedValue({
      requested: 2,
      deleted: 1,
      alreadyAbsent: 0,
      failed: [
        {
          id: resourceIds[1],
          code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
        },
      ],
    });
    const { result } = await renderProvider();
    mockListConversations.mockRejectedValueOnce(new Error('network'));

    await act(async () => {
      await result.current.deleteConversations(resourceIds.slice(0, 2));
    });

    expect(result.current.conversations.map(({ id }) => id)).toEqual([
      resourceIds[1],
      resourceIds[2],
    ]);
  });

  it('keeps the list as it is when every conversation failed to delete', async () => {
    mockDeleteConversations.mockResolvedValue({
      requested: 2,
      deleted: 0,
      alreadyAbsent: 0,
      failed: resourceIds.slice(0, 2).map((id) => ({
        id,
        code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
      })),
    });
    const { result } = await renderProvider();

    await act(async () => {
      await result.current.deleteConversations(resourceIds.slice(0, 2));
    });

    expect(mockListConversations).toHaveBeenCalledOnce();
    expect(result.current.conversations).toHaveLength(resourceIds.length);
  });

  it('refreshes the list when the only request threw, because the outcome is unknown', async () => {
    mockDeleteConversations.mockRejectedValue(new Error('timeout'));
    const { result } = await renderProvider();
    mockListConversations.mockResolvedValueOnce({
      items: [toListItem(resourceIds[2])],
    });

    let failedCount = 0;
    await act(async () => {
      const deletion = await result.current.deleteConversations(
        resourceIds.slice(0, 2),
      );
      failedCount = deletion.failed.length;
    });

    expect(failedCount).toBe(2);
    expect(mockListConversations).toHaveBeenCalledTimes(2);
    expect(result.current.conversations.map(({ id }) => id)).toEqual([
      resourceIds[2],
    ]);
  });

  describe('drafts', () => {
    const DRAFTS_KEY = 'conversationDrafts:v2:user-1';
    const storedDraftIds = () =>
      Object.keys(
        JSON.parse(window.sessionStorage.getItem(DRAFTS_KEY) ?? '{"drafts":{}}')
          .drafts,
      );

    beforeEach(() => {
      window.sessionStorage.clear();
      window.sessionStorage.setItem(
        DRAFTS_KEY,
        JSON.stringify({
          version: 1,
          drafts: Object.fromEntries(
            resourceIds.map((id) => [
              toPanelConversationId(id),
              { text: id, skills: [], updatedAt: 1 },
            ]),
          ),
        }),
      );
    });
    afterEach(() => window.sessionStorage.clear());

    it('drops the drafts of the conversations that were deleted and keeps those of the ones that failed', async () => {
      mockDeleteConversations.mockResolvedValue({
        requested: 3,
        deleted: 2,
        alreadyAbsent: 0,
        failed: [
          {
            id: resourceIds[1],
            code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
          },
        ],
      });
      const { result } = await renderProvider();

      await act(async () => {
        await result.current.deleteConversations(resourceIds);
      });

      expect(storedDraftIds()).toEqual([toPanelConversationId(resourceIds[1])]);
    });
  });
});
