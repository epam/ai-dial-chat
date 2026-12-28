import { ConversationErrorCode } from '@epam/ai-dial-chat-api-client';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversations } from '../../../context/ConversationsContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import ConversationPanelView from '../ConversationPanelView';
import {
  SHARE_LABEL,
  PUBLISH_LABEL,
  mockShowNotification,
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import {
  deploymentsValue,
  mockNavigate,
  panelPropsLog,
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

  describe('ConversationPanelView — navigation keeps panel inputs', () => {
    const ordinary = (id: string) => ({
      id,
      title: id,
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: false,
      publishedWithMe: false,
    });

    it('keeps the conversations array and getActions when switching between ordinary conversations', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [ordinary('conv1'), ordinary('conv2')],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      const { rerender } = render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv1"
        />,
      );
      const before = panelPropsLog[panelPropsLog.length - 1];

      rerender(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv2"
        />,
      );
      const after = panelPropsLog[panelPropsLog.length - 1];

      expect(after).not.toBe(before);
      expect(after.conversations).toBe(before.conversations);
      expect(after.getActions).toBe(before.getActions);
    });

    it('still reports duplicating the open read-only conversation', async () => {
      const onDuplicateReadonly = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [{ ...ordinary('conv1'), sharedWithMe: true }],
        duplicateConversation: vi.fn().mockResolvedValue('conv1-copy'),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv1"
          onDuplicateReadonly={onDuplicateReadonly}
        />,
      );

      fireEvent.click(
        screen.getByRole('button', { name: 'buttons.duplicate' }),
      );

      await waitFor(() => expect(onDuplicateReadonly).toHaveBeenCalledOnce());
    });

    it.each([
      ['an owned', false, 'conversations/bucket/hidden-model__Chat'],
      ['a shared', true, 'conversations/bucket/hidden-model__Chat'],
      [
        'an owned in-folder',
        false,
        'conversations/bucket/qa-run/hidden-model__Chat__uuid',
      ],
      [
        'a shared in-folder',
        true,
        'conversations/bucket/qa-run/nested/hidden-model__Chat',
      ],
    ])(
      'offers no Duplicate on %s conversation whose model is hidden',
      (_, sharedWithMe, conversationId) => {
        deploymentsValue.items = [{ id: 'hidden-model', isHidden: true }];
        try {
          vi.mocked(useConversations).mockReturnValue({
            ...baseContextValue,
            conversations: [
              {
                ...ordinary(conversationId),
                sharedWithMe,
              },
            ],
          } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
          render(<ConversationPanelView {...defaultProps} />);

          expect(
            screen.queryByRole('button', { name: 'buttons.duplicate' }),
          ).toBeNull();
        } finally {
          deploymentsValue.items = [];
        }
      },
    );

    describe('with a hidden model', () => {
      const renderRow = (
        conversationId: string,
        activeConversationId?: string,
      ) => {
        vi.mocked(useConversations).mockReturnValue({
          ...baseContextValue,
          conversations: [ordinary(conversationId)],
        } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
        render(
          <ConversationPanelView
            {...defaultProps}
            activeConversationId={activeConversationId}
          />,
        );
      };

      afterEach(() => {
        deploymentsValue.items = [];
        deploymentsValue.selectedItemId = null;
      });

      it('offers no Share or Publish on a row whose model is hidden', () => {
        deploymentsValue.items = [{ id: 'hidden-model', isHidden: true }];
        renderRow('conversations/bucket/hidden-model__Chat');

        expect(screen.queryByRole('button', { name: SHARE_LABEL })).toBeNull();
        expect(
          screen.queryByRole('button', { name: PUBLISH_LABEL }),
        ).toBeNull();
      });

      it('judges the open conversation by the model selected in it now, not the one in its path', () => {
        deploymentsValue.items = [
          { id: 'visible-model' },
          { id: 'hidden-model', isHidden: true },
        ];
        deploymentsValue.selectedItemId = 'hidden-model';
        const id = 'conversations/bucket/visible-model__Chat';
        renderRow(id, id);

        expect(
          screen.queryByRole('button', { name: 'buttons.duplicate' }),
        ).toBeNull();
        expect(screen.queryByRole('button', { name: SHARE_LABEL })).toBeNull();
        expect(
          screen.queryByRole('button', { name: PUBLISH_LABEL }),
        ).toBeNull();
      });

      it('offers Duplicate, Share and Publish again once the open conversation is switched to a visible model', () => {
        deploymentsValue.items = [
          { id: 'visible-model' },
          { id: 'hidden-model', isHidden: true },
        ];
        deploymentsValue.selectedItemId = 'visible-model';
        const id = 'conversations/bucket/hidden-model__Chat';
        renderRow(id, id);

        expect(
          screen.getByRole('button', { name: 'buttons.duplicate' }),
        ).toBeTruthy();
        expect(screen.getByRole('button', { name: SHARE_LABEL })).toBeTruthy();
        expect(
          screen.getByRole('button', { name: PUBLISH_LABEL }),
        ).toBeTruthy();
      });
    });

    it.each([
      [
        'the unavailable-model text when the server refuses a hidden current model',
        ConversationErrorCode.ConversationDuplicateModelHidden,
        'conversationPanel.duplicateUnavailableModel',
      ],
      [
        'the generic error for any other failure',
        undefined,
        'conversationPanel.duplicateError',
      ],
    ])('shows %s', async (_, code, expectedMessage) => {
      /*
       * The path names a visible model; the model the chat was switched to is
       * hidden, which only the server can see (#9183).
       */
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [ordinary('conversations/bucket/visible-model__Chat')],
        duplicateConversation: vi.fn().mockRejectedValue({
          response: new Response(JSON.stringify({ statusCode: 403, code }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }),
        }),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(
        screen.getByRole('button', { name: 'buttons.duplicate' }),
      );

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'error',
            message: expectedMessage,
          }),
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('ConversationPanelView — share', () => {
    it('owned conversation menu includes Share', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.getByRole('button', { name: SHARE_LABEL })).toBeTruthy();
    });

    it('readonly (shared-with-me) conversation menu excludes Share', () => {
      const sharedConversation = {
        id: 'conv2',
        title: 'Shared chat',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: true,
        publishedWithMe: false,
      };

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv2"
        />,
      );

      expect(screen.queryByRole('button', { name: SHARE_LABEL })).toBeNull();
    });

    it('clicking Share opens the popover for the conversation path', async () => {
      const user = userEvent.setup();
      render(<ConversationPanelView {...defaultProps} />);

      await user.click(screen.getByRole('button', { name: SHARE_LABEL }));

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('conv1')).toBeTruthy();
    });

    it('closing the popover clears the pending share state', async () => {
      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(screen.getByRole('button', { name: SHARE_LABEL }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Close share' }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    });

    it('excludes Share from the menu when conversations-sharing is disabled', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) => feature !== OverlayFeature.ConversationsSharing,
      );
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.queryByRole('button', { name: SHARE_LABEL })).toBeNull();
    });
  });

  describe('ConversationPanelView — publish', () => {
    it('owned conversation menu includes Publish', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.getByRole('button', { name: PUBLISH_LABEL })).toBeTruthy();
    });

    it('readonly (shared-with-me) conversation menu excludes Publish', () => {
      const sharedConversation = {
        id: 'conv2',
        title: 'Shared chat',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: true,
        publishedWithMe: false,
      };

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv2"
        />,
      );

      expect(screen.queryByRole('button', { name: PUBLISH_LABEL })).toBeNull();
    });

    it('published-with-me conversation menu excludes Publish', () => {
      const publishedConversation = {
        id: 'conv3',
        title: 'Published chat',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: false,
        publishedWithMe: true,
      };

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [publishedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv3"
        />,
      );

      expect(screen.queryByRole('button', { name: PUBLISH_LABEL })).toBeNull();
    });

    it('clicking Publish opens the panel for the conversation path and title', async () => {
      const user = userEvent.setup();
      render(<ConversationPanelView {...defaultProps} />);

      await user.click(screen.getByRole('button', { name: PUBLISH_LABEL }));

      const dialog = screen.getByRole('dialog', {
        name: 'publish conversation',
      });
      expect(within(dialog).getByText('conv1')).toBeTruthy();
      expect(within(dialog).getByText('action trigger conv1')).toBeTruthy();
    });

    it('closing the panel clears the pending publish state', async () => {
      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(screen.getByRole('button', { name: PUBLISH_LABEL }));
      const dialog = screen.getByRole('dialog', {
        name: 'publish conversation',
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'publish conversation' }),
        ).toBeNull();
      });
    });

    it('excludes Publish from the menu when conversations-publishing is disabled', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) => feature !== OverlayFeature.ConversationsPublishing,
      );
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.queryByRole('button', { name: PUBLISH_LABEL })).toBeNull();
    });
  });
});
