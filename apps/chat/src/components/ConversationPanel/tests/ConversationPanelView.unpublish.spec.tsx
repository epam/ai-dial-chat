import { UnpublishOutcome } from '@epam/ai-dial-chat-api-client';
import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishI18nKeys } from '../../../constants/translation-keys';
import { useFeatureFlag } from '../../../context/AppConfigContext';
import { useConversations } from '../../../context/ConversationsContext';
import {
  getConversationPublishHistory,
  unpublishConversation,
} from '../../../server-api/conversation-publish.api';
import { preloadPublishConversationPanel } from '../../PublishConversationPanelContainer/load-publish-conversation-panel';
import ConversationPanelView from '../ConversationPanelView';
import {
  PUBLISH_LABEL,
  UNPUBLISH_LABEL,
  mockShowNotification,
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import {
  mockOrgUnitsState,
  mockSessionUser,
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

  describe('ConversationPanelView — unpublish', () => {
    const historyEntry = (folderPath: string) => ({
      path: 'conversations/bucket-123/conv1',
      folderPath,
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    const openActionMenu = async () =>
      userEvent.click(
        screen.getByRole('button', { name: 'action trigger conv1' }),
      );

    beforeEach(() => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue([]);
    });

    it('issues no history request while rendering the list', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(getConversationPublishHistory).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('button', { name: UNPUBLISH_LABEL }),
      ).toBeNull();
    });

    it('requests history once when the row action menu opens', async () => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue([
        historyEntry('Organization/Shared chats'),
      ]);
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();
      await openActionMenu();

      await waitFor(() =>
        expect(getConversationPublishHistory).toHaveBeenCalledTimes(1),
      );
      expect(getConversationPublishHistory).toHaveBeenCalledWith('conv1');
    });

    it('preloads the publish panel chunk when the row action menu opens', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(preloadPublishConversationPanel).not.toHaveBeenCalled();

      await openActionMenu();

      expect(preloadPublishConversationPanel).toHaveBeenCalled();
    });

    it('shows Unpublish once history resolves with a folder', async () => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue([
        historyEntry('Organization/Shared chats'),
      ]);
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();

      expect(
        await screen.findByRole('button', { name: UNPUBLISH_LABEL }),
      ).toBeTruthy();
    });

    /* The two are mutually exclusive: the menu shows the conversation's state. */
    it('replaces Publish with Unpublish once history resolves with a folder', async () => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue([
        historyEntry('Organization/Shared chats'),
      ]);
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();

      await screen.findByRole('button', { name: UNPUBLISH_LABEL });
      expect(screen.queryByRole('button', { name: PUBLISH_LABEL })).toBeNull();
    });

    it('keeps Publish for a never-published conversation', async () => {
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();

      await waitFor(() =>
        expect(getConversationPublishHistory).toHaveBeenCalledOnce(),
      );
      expect(screen.getByRole('button', { name: PUBLISH_LABEL })).toBeTruthy();
    });

    it('hides Unpublish for a never-published conversation', async () => {
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();

      await waitFor(() =>
        expect(getConversationPublishHistory).toHaveBeenCalledOnce(),
      );
      expect(
        screen.queryByRole('button', { name: UNPUBLISH_LABEL }),
      ).toBeNull();
    });

    it('hides Unpublish and raises no notification when the lookup fails', async () => {
      vi.mocked(getConversationPublishHistory).mockRejectedValue(
        new Error('503'),
      );
      render(<ConversationPanelView {...defaultProps} />);

      await openActionMenu();

      await waitFor(() =>
        expect(getConversationPublishHistory).toHaveBeenCalledOnce(),
      );
      expect(
        screen.queryByRole('button', { name: UNPUBLISH_LABEL }),
      ).toBeNull();
      expect(mockShowNotification).not.toHaveBeenCalled();
    });
  });

  describe('ConversationPanelView — unpublish confirmation', () => {
    const historyEntry = (folderPath: string) => ({
      path: 'conversations/bucket-123/conv1',
      folderPath,
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    const openUnpublishPopup = async (folders: string[]) => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue(
        folders.map(historyEntry),
      );
      render(<ConversationPanelView {...defaultProps} />);
      await userEvent.click(
        screen.getByRole('button', { name: 'action trigger conv1' }),
      );
      await userEvent.click(
        await screen.findByRole('button', { name: UNPUBLISH_LABEL }),
      );
    };

    /*
     * The row menu entry and the popup's confirm share the same label, so the
     * confirm button is addressed through the dialog it lives in.
     */
    const dialog = () => within(screen.getByRole('dialog'));
    const confirmButton = () =>
      dialog().getByRole('button', { name: UNPUBLISH_LABEL });

    it('requests unpublish with the bucket-relative path and the single folder', async () => {
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(confirmButton());

      expect(unpublishConversation).toHaveBeenCalledWith(
        'conv1',
        'Organization/Shared chats',
      );
    });

    it('reports a submitted request and leaves the conversation list alone', async () => {
      const mockRefresh = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(confirmButton());

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'entityNotifications.conversation.unpublishRequestedTitle',
          }),
        ),
      );
      expect(mockRefresh).not.toHaveBeenCalled();
    });

    it('requires a folder choice when the conversation is published to several', async () => {
      await openUnpublishPopup([
        'Organization/Shared chats',
        'Organization/Ops',
      ]);

      const radios = dialog().getAllByRole('radio');
      expect(radios).toHaveLength(2);
      expect(radios.some((radio) => (radio as HTMLInputElement).checked)).toBe(
        false,
      );
      expect(confirmButton().hasAttribute('disabled')).toBe(true);

      await userEvent.click(dialog().getByRole('radio', { name: 'Ops' }));

      expect(confirmButton().hasAttribute('disabled')).toBe(false);

      await userEvent.click(confirmButton());

      expect(unpublishConversation).toHaveBeenCalledWith(
        'conv1',
        'Organization/Ops',
      );
    });

    it('raises no success notification when the request fails', async () => {
      vi.mocked(unpublishConversation).mockRejectedValue(
        new Error('Forbidden'),
      );
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(confirmButton());

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'error',
            title: 'publish.unpublishFailedTitle',
          }),
        ),
      );
      expect(unpublishConversation).toHaveBeenCalledOnce();
      expect(
        mockShowNotification.mock.calls.some(
          ([notification]) => notification.variant === 'success',
        ),
      ).toBe(false);
    });

    it('keeps both actions rendered and disabled while the request is in flight', async () => {
      vi.mocked(unpublishConversation).mockReturnValue(
        new Promise(() => undefined),
      );
      await openUnpublishPopup(['Organization/Shared chats']);
      const status = dialog().getByRole('status');
      expect(status.textContent).toBe('');

      await userEvent.click(confirmButton());

      expect(confirmButton().hasAttribute('disabled')).toBe(true);
      expect(
        dialog()
          .getByRole('button', { name: 'buttons.cancel' })
          .hasAttribute('disabled'),
      ).toBe(true);
      // The confirm button's spinner is a second status node; the region itself must not remount.
      expect(dialog().getAllByRole('status')).toContain(status);
      expect(status.textContent).toBe('conversationUnpublish.requestingStatus');
    });

    it('dismisses without a request when Cancel is clicked', async () => {
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(
        dialog().getByRole('button', { name: 'buttons.cancel' }),
      );

      expect(unpublishConversation).not.toHaveBeenCalled();
    });
  });
  describe('ConversationPanelView — unpublish copy and outcome', () => {
    const historyEntry = (folderPath: string) => ({
      path: 'conversations/bucket-123/conv1',
      folderPath,
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });
    const REQUEST_COPY = 'conversationUnpublish.confirmMessage';
    const DIRECT_COPY = PublishI18nKeys.UnpublishConfirmMessageDirect;

    const openUnpublishPopup = async (folders: string[]) => {
      vi.mocked(getConversationPublishHistory).mockResolvedValue(
        folders.map(historyEntry),
      );
      render(<ConversationPanelView {...defaultProps} />);
      await userEvent.click(
        screen.getByRole('button', { name: 'action trigger conv1' }),
      );
      await userEvent.click(
        await screen.findByRole('button', { name: UNPUBLISH_LABEL }),
      );
    };
    const dialog = () => within(screen.getByRole('dialog'));
    const confirmButton = () =>
      dialog().getByRole('button', { name: UNPUBLISH_LABEL });
    const result = (outcome?: UnpublishOutcome) => ({
      path: 'conversations/bucket-123/conv1',
      folderPath: 'Organization/Shared chats',
      requestedAt: '2026-08-13T10:00:00.000Z',
      requestedBy: 'Test User',
      outcome,
    });

    afterEach(() => {
      mockSessionUser.isAdmin = false;
      mockOrgUnitsState.status = 'idle';
      mockOrgUnitsState.hasAdminAccess = false;
      mockOrgUnitsState.canApprovePublicationsAt.mockImplementation(
        () => false,
      );
      mockOrgUnitsState.isInsideOrgUnit.mockImplementation(() => false);
      vi.mocked(useFeatureFlag).mockReturnValue(false);
    });

    it('shows the direct copy to an administrator inside an org unit', async () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockSessionUser.isAdmin = true;
      mockOrgUnitsState.status = OrgUnitsStatus.Ready;
      mockOrgUnitsState.canApprovePublicationsAt.mockImplementation(() => true);
      mockOrgUnitsState.isInsideOrgUnit.mockImplementation(() => true);
      await openUnpublishPopup(['Organization/Shared chats']);

      expect(screen.getByText(DIRECT_COPY, { exact: false })).toBeTruthy();
      expect(screen.queryByText(REQUEST_COPY)).toBeNull();
    });

    it('keeps the request copy for an administrator outside every org unit', async () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockSessionUser.isAdmin = true;
      mockOrgUnitsState.status = OrgUnitsStatus.Ready;
      mockOrgUnitsState.canApprovePublicationsAt.mockImplementation(() => true);
      mockOrgUnitsState.isInsideOrgUnit.mockImplementation(() => false);
      await openUnpublishPopup(['Organization/Shared chats']);

      expect(screen.getByText(REQUEST_COPY)).toBeTruthy();
    });

    it('keeps the request copy for a non-approver', async () => {
      await openUnpublishPopup(['Organization/Shared chats']);

      expect(screen.getByText(REQUEST_COPY)).toBeTruthy();
    });

    it('shows the direct copy to a unit approver of the folder once the rights are ready', async () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnitsState.status = OrgUnitsStatus.Ready;
      mockOrgUnitsState.canApprovePublicationsAt.mockImplementation((path) =>
        path.startsWith('Organization/Shared'),
      );
      mockOrgUnitsState.isInsideOrgUnit.mockImplementation((path) =>
        path.startsWith('Organization/Shared'),
      );
      await openUnpublishPopup(['Organization/Shared chats']);

      expect(screen.getByText(DIRECT_COPY)).toBeTruthy();
      expect(mockOrgUnitsState.refreshUnits).toHaveBeenCalled();
    });

    it('keeps the request copy while the org-units flag is off', async () => {
      mockOrgUnitsState.status = OrgUnitsStatus.Ready;
      mockOrgUnitsState.canApprovePublicationsAt.mockImplementation(() => true);
      await openUnpublishPopup(['Organization/Shared chats']);

      expect(screen.getByText(REQUEST_COPY)).toBeTruthy();
      expect(mockOrgUnitsState.refreshUnits).not.toHaveBeenCalled();
    });

    it('raises the Unpublished notification and refreshes the list once for a removal', async () => {
      const mockRefresh = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      vi.mocked(unpublishConversation).mockResolvedValue(
        result(UnpublishOutcome.Removed) as never,
      );
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(confirmButton());

      await waitFor(() => expect(mockRefresh).toHaveBeenCalledOnce());
      expect(mockShowNotification).toHaveBeenCalledOnce();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'success',
          title: 'publish.unpublishedTitle',
        }),
      );
    });

    it.each([
      ['a requested outcome', UnpublishOutcome.Requested],
      ['a response without outcome', undefined],
    ])('refreshes nothing for %s', async (_name, outcome) => {
      const mockRefresh = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      vi.mocked(unpublishConversation).mockResolvedValue(
        result(outcome) as never,
      );
      await openUnpublishPopup(['Organization/Shared chats']);

      await userEvent.click(confirmButton());

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'entityNotifications.conversation.unpublishRequestedTitle',
          }),
        ),
      );
      expect(mockRefresh).not.toHaveBeenCalled();
    });
  });
});
