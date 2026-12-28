import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanelI18nKeys } from '../../../constants/translation-keys';
import { useConversations } from '../../../context/ConversationsContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import { toPanelConversationId } from '../../../utils/conversation-id-match';
import ConversationPanelView from '../ConversationPanelView';
import {
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import {
  panelPropsLog,
  panelRenderCount,
  pinnedProjectsPanelState,
  visibleIdsCallbacks,
} from './conversation-panel-view-mocks';

vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUseResolveCatalogIconUrl(),
);
vi.mock('@epam/ai-dial-conversation-panel', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockConversationPanel(
    importOriginal,
  ),
);
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./conversation-panel-view-mocks')).mockTablerIcons(),
);
vi.mock('react-i18next', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactI18next(),
);
vi.mock('react-router', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactRouter(),
);
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../context/ConversationsContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../server-api/share.api');
vi.mock('../../../server-api/conversation-publish.api', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockConversationPublishApi(),
);
vi.mock('../../../hooks/projects/usePinnedProjectsPanel', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUsePinnedProjectsPanel(),
);
vi.mock(
  '../../PinnedProjectActionOverlays/PinnedProjectActionOverlays',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPinnedProjectActionOverlays(),
);
vi.mock('../../../server-api/api-client', async () =>
  (await import('./conversation-panel-view-mocks')).mockApiClient(),
);
vi.mock('../../../context/DeploymentsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockDeploymentsContext(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockChatShared(
    importOriginal,
  ),
);
vi.mock('../../../hooks/useUiFeature');
vi.mock('../../../constants/routes', async () =>
  (await import('./conversation-panel-view-mocks')).mockRoutes(),
);
vi.mock('../../../utils/icon-path', async () =>
  (await import('./conversation-panel-view-mocks')).mockIconPath(),
);
vi.mock(
  '../../PublishConversationPanelContainer/load-publish-conversation-panel',
  async (importOriginal) =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockLoadPublishConversationPanel(importOriginal),
);
vi.mock(
  '../../PublishConversationPanelContainer/PublishConversationPanelContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPublishConversationPanelContainer(),
);
vi.mock(
  '@epam/ai-dial-chat-hooks/conversation-transfer',
  async (importOriginal) =>
    (await import('./conversation-panel-view-mocks')).mockConversationTransfer(
      importOriginal,
    ),
);
vi.mock('../../../context/auth/UserContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockUserContext(),
);
vi.mock('../../../context/OrgUnitsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockOrgUnitsContext(),
);
vi.mock('../get-conversation-source', async () =>
  (await import('./conversation-panel-view-mocks')).mockGetConversationSource(),
);
vi.mock(
  '../../ShareConversationPopoverContainer/ShareConversationPopoverContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockShareConversationPopoverContainer(),
);

describe('ConversationPanelView', () => {
  beforeEach(setupConversationPanelView);

  describe('ConversationPanelView — loading', () => {
    afterEach(() => {
      pinnedProjectsPanelState.isLoading = false;
    });

    it('passes the translated loading label to the list', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(panelPropsLog.at(-1)?.loadingLabel).toBe(
        ConversationPanelI18nKeys.Loading,
      );
    });

    it('shows the loaded conversations while the pinned project trees first load, holding only the Pinned section', () => {
      pinnedProjectsPanelState.isLoading = true;

      render(<ConversationPanelView {...defaultProps} />);

      expect(panelPropsLog.at(-1)?.isLoading).toBe(false);
      expect(panelPropsLog.at(-1)?.pinnedProjects?.isLoading).toBe(true);
      expect(panelPropsLog.at(-1)?.pinnedProjectsLoadingLabel).toBe(
        ConversationPanelI18nKeys.PinnedProjectsLoading,
      );
    });

    it('shows the list once the conversations and the pinned trees have loaded', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(panelPropsLog.at(-1)?.isLoading).toBe(false);
    });
  });

  describe('ConversationPanelView — memo boundary', () => {
    it('re-renders the lib panel when the active conversation changes', () => {
      const { rerender } = render(<ConversationPanelView {...defaultProps} />);
      const rendersAfterMount = panelRenderCount.current;

      rerender(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv2"
        />,
      );

      expect(panelRenderCount.current).toBeGreaterThan(rendersAfterMount);
    });
  });

  describe('ConversationPanelView — mark conversation viewed on open', () => {
    const unreadTaskConversation = {
      id: 'task1',
      title: 'Task 1',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: false,
      publishedWithMe: false,
      isScheduledTask: true,
      isUnread: true,
    };

    it('marks an active task conversation viewed', () => {
      const mockMarkConversationViewed = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [unreadTaskConversation],
        markConversationViewed: mockMarkConversationViewed,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="task1"
        />,
      );

      expect(mockMarkConversationViewed).toHaveBeenCalledWith('task1');
    });

    it('calls markConversationViewed again when activeConversationId changes to another unread task conversation (direct navigation)', () => {
      const secondUnreadTask = {
        ...unreadTaskConversation,
        id: 'task2',
      };
      const mockMarkConversationViewed = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [unreadTaskConversation, secondUnreadTask],
        markConversationViewed: mockMarkConversationViewed,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      const { rerender } = render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="task1"
        />,
      );
      expect(mockMarkConversationViewed).toHaveBeenCalledWith('task1');

      rerender(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="task2"
        />,
      );

      expect(mockMarkConversationViewed).toHaveBeenCalledWith('task2');
    });

    it('leaves marking an active regular chat to the conversation page', () => {
      const mockMarkConversationViewed = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [
          {
            ...unreadTaskConversation,
            id: 'chat9',
            isScheduledTask: false,
          },
        ],
        markConversationViewed: mockMarkConversationViewed,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="chat9"
        />,
      );

      expect(mockMarkConversationViewed).not.toHaveBeenCalled();
    });

    it('does not call markConversationViewed when no conversation is active', () => {
      const mockMarkConversationViewed = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        markConversationViewed: mockMarkConversationViewed,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(mockMarkConversationViewed).not.toHaveBeenCalled();
    });

    it('passes isUnread through to the ConversationPanel item for a scheduler-created, unread conversation', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [unreadTaskConversation],
        markConversationViewed: vi.fn(),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(screen.getByLabelText('unread indicator task1')).toBeTruthy();
    });

    it('does not pass isUnread through for a read scheduler-created conversation', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [{ ...unreadTaskConversation, isUnread: false }],
        markConversationViewed: vi.fn(),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(screen.queryByLabelText('unread indicator task1')).toBeNull();
    });
  });

  describe('ConversationPanelView — unread dot for regular chats', () => {
    const unreadChat = {
      id: 'chat9',
      title: 'Chat 9',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: false,
      publishedWithMe: false,
      isScheduledTask: false,
      isUnread: true,
    };

    const mockContext = () =>
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [unreadChat],
        markConversationViewed: vi.fn(),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    it('shows the dot for an unread regular chat that is not open', () => {
      mockContext();

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(screen.getByLabelText('unread indicator chat9')).toBeTruthy();
    });

    it('hides the dot while that chat is the open conversation', () => {
      mockContext();

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="chat9"
        />,
      );

      expect(screen.queryByLabelText('unread indicator chat9')).toBeNull();
    });

    it('shows the dot as soon as the user navigates away from the chat', () => {
      mockContext();
      const { rerender } = render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="chat9"
        />,
      );
      expect(screen.queryByLabelText('unread indicator chat9')).toBeNull();

      rerender(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(screen.getByLabelText('unread indicator chat9')).toBeTruthy();
    });

    it('keeps showing the dot of another chat while a different one is open', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [unreadChat, { ...unreadChat, id: 'chat10' }],
        markConversationViewed: vi.fn(),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="chat9"
        />,
      );

      expect(screen.queryByLabelText('unread indicator chat9')).toBeNull();
      expect(screen.getByLabelText('unread indicator chat10')).toBeTruthy();
    });
  });

  describe('ConversationPanelView — one row per scheduled task', () => {
    const taskRun = (runId: string, createdAt: number, isUnread = false) => ({
      id: `conversations/bucket/.scheduler/s1/gpt-4__Daily__${runId}`,
      title: 'Daily',
      isPinned: false,
      createdAt,
      updatedAt: createdAt,
      sharedWithMe: false,
      publishedWithMe: false,
      isReadonly: false,
      isScheduledTask: true,
      scheduleId: 's1',
      runId,
      isUnread,
    });
    const plainChat = {
      id: 'conversations/bucket/gpt-4__Plain chat',
      title: 'Plain chat',
      isPinned: false,
      updatedAt: 50,
      sharedWithMe: false,
      publishedWithMe: false,
      isReadonly: false,
      isScheduledTask: false,
    };
    const oldest = taskRun('run-a', 100);
    const older = taskRun('run-b', 200, true);
    const newest = taskRun('run-c', 300);

    const mockContextList = (
      conversations: unknown[],
      overrides: Record<string, unknown> = {},
    ) => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations,
        ...overrides,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    };

    const rowFor = (runId: string) =>
      screen.queryByRole('button', { name: new RegExp(`__${runId}$`) });

    it('renders several runs of one task as a single row for the newest run', () => {
      mockContextList([oldest, newest, older, plainChat]);

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(rowFor('run-c')).toBeTruthy();
      expect(rowFor('run-a')).toBeNull();
      expect(rowFor('run-b')).toBeNull();
      expect(
        screen.getByRole('button', { name: /gpt-4__Plain chat$/ }),
      ).toBeTruthy();
    });

    it('gives every task row the scheduled-task icon and no TASK label', () => {
      mockContextList([newest, plainChat]);

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );

      expect(screen.getByTestId(/^leading icon .*__run-c$/)).toBeTruthy();
      expect(screen.queryByTestId(/^leading icon .*Plain chat$/)).toBeNull();
      expect(screen.queryByText('TASK')).toBeNull();
    });

    it('shows the next run once the shown run is gone from the list', () => {
      mockContextList([oldest, older, newest]);
      const { rerender } = render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );
      expect(rowFor('run-c')).toBeTruthy();

      mockContextList([oldest, older]);
      /*
       * A fresh callback defeats the view's `memo`, standing in for the
       * re-render a real context update would trigger.
       */
      rerender(
        <ConversationPanelView
          {...defaultProps}
          onRequestedFilterChange={vi.fn()}
          activeConversationId={undefined}
        />,
      );

      expect(rowFor('run-b')).toBeTruthy();
      expect(rowFor('run-c')).toBeNull();
    });

    it('shows an opened older run as the task row and still marks it viewed', () => {
      const mockMarkConversationViewed = vi.fn();
      mockContextList([oldest, older, newest], {
        markConversationViewed: mockMarkConversationViewed,
      });

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={older.id}
        />,
      );

      expect(rowFor('run-b')).toBeTruthy();
      expect(rowFor('run-c')).toBeNull();
      expect(mockMarkConversationViewed).toHaveBeenCalledWith(older.id);
    });
  });

  describe('ConversationPanelView — UI feature gates', () => {
    it('does not render the panel when conversations-section is disabled', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) => feature !== OverlayFeature.ConversationsSection,
      );
      render(<ConversationPanelView {...defaultProps} />);
      expect(
        screen.queryByRole('region', { name: 'conversation panel' }),
      ).toBeNull();
    });

    it('renders the panel when conversations-section is enabled', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(
        screen.getByRole('region', { name: 'conversation panel' }),
      ).toBeTruthy();
    });
  });

  describe('ConversationPanelView — visible-ID priority', () => {
    const encodedId = 'conversations/bucket-123/gpt-4o__My%20chat';
    const conversation = {
      id: encodedId,
      title: 'My chat',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: false,
      publishedWithMe: false,
    };

    beforeEach(() => {
      visibleIdsCallbacks.length = 0;
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [conversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    });

    const registrations = () =>
      vi.mocked(baseContextValue.setVisibleConversationIds).mock.calls;

    it('registers the list resource IDs behind the visible panel rows', () => {
      render(<ConversationPanelView {...defaultProps} />);
      act(() =>
        visibleIdsCallbacks[0]([toPanelConversationId(encodedId), 'unknown']),
      );
      expect(registrations().at(-1)).toEqual([expect.any(String), [encodedId]]);
    });

    it('clears its registration while hidden and restores it when shown again', () => {
      const { rerender } = render(<ConversationPanelView {...defaultProps} />);
      act(() => visibleIdsCallbacks[0]([toPanelConversationId(encodedId)]));
      const [viewKey] = registrations().at(-1) ?? [];

      rerender(<ConversationPanelView {...defaultProps} isVisible={false} />);
      expect(registrations().at(-1)).toEqual([viewKey, null]);
      act(() => visibleIdsCallbacks[0]([]));
      expect(registrations().at(-1)).toEqual([viewKey, null]);
      act(() => visibleIdsCallbacks[0]([toPanelConversationId(encodedId)]));

      rerender(<ConversationPanelView {...defaultProps} isVisible />);
      expect(registrations().at(-1)).toEqual([viewKey, [encodedId]]);
    });

    it('clears only the unmounted view when two views are registered', () => {
      const { unmount: unmountFirst } = render(
        <ConversationPanelView {...defaultProps} />,
      );
      render(<ConversationPanelView {...defaultProps} />);
      act(() => visibleIdsCallbacks[0]([toPanelConversationId(encodedId)]));
      act(() => visibleIdsCallbacks[1]([toPanelConversationId(encodedId)]));
      const firstKey = registrations().at(-2)?.[0];
      const secondKey = registrations().at(-1)?.[0];
      expect(firstKey).not.toBe(secondKey);

      vi.mocked(baseContextValue.setVisibleConversationIds).mockClear();
      unmountFirst();
      expect(registrations()).toEqual([[firstKey, null]]);
    });
  });
});
