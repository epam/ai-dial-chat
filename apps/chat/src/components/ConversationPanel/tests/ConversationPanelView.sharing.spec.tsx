import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversations } from '../../../context/ConversationsContext';
import {
  discardSharedCatalogItem,
  revokeSharedAccess,
} from '../../../server-api/share.api';
import ConversationPanelView from '../ConversationPanelView';
import {
  CANCEL_BUTTON,
  DELETE_CONFIRM_BUTTON,
  UNSHARE_BUTTON,
  UNSHARE_CONFIRM_TITLE,
  UNSHARE_ERROR,
  REVOKE_BUTTON,
  REVOKE_BUTTON_WITH_COUNT,
  REVOKE_CONFIRM_TITLE,
  REVOKE_ERROR,
  mockShowNotification,
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import {
  getShareRecipientsCount,
  mockNavigate,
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

  describe('ConversationPanelView — unshare (Remove from My List)', () => {
    const sharedConversation = {
      id: 'conv1',
      title: 'Shared chat',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: true,
      publishedWithMe: false,
    };

    beforeEach(() => {
      vi.mocked(discardSharedCatalogItem).mockResolvedValue({ success: true });
    });

    it('shared-with-me row menu includes Remove from My List', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.getByRole('button', { name: UNSHARE_BUTTON })).toBeTruthy();
    });

    it('owned row menu renders exactly one Delete action (the owner-delete, not an extra unshare one)', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(
        screen.getAllByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      ).toHaveLength(1);
    });

    it('published-with-me (not shared-with-me) row menu does not include Remove from My List', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [
          { ...sharedConversation, sharedWithMe: false, publishedWithMe: true },
        ],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.queryByRole('button', { name: UNSHARE_BUTTON })).toBeNull();
    });

    it('clicking Remove from My List opens confirmation without calling the discard API', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText(UNSHARE_CONFIRM_TITLE)).toBeTruthy();
      expect(discardSharedCatalogItem).not.toHaveBeenCalled();
    });

    it('confirm calls discardSharedCatalogItem exactly once and disables the button while pending', async () => {
      let resolveDiscard: (value: { success: boolean }) => void = () =>
        undefined;
      vi.mocked(discardSharedCatalogItem).mockReturnValue(
        new Promise((resolve) => {
          resolveDiscard = resolve;
        }),
      );
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      const confirmButton = within(dialog).getByRole('button', {
        name: UNSHARE_BUTTON,
      });

      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);

      expect(discardSharedCatalogItem).toHaveBeenCalledOnce();
      expect(discardSharedCatalogItem).toHaveBeenCalledWith('conv1');
      expect(confirmButton.hasAttribute('disabled')).toBe(true);

      await act(async () => {
        resolveDiscard({ success: true });
      });
    });

    it('successful discard of a non-active conversation refreshes and notifies without navigating', async () => {
      const otherConversation = {
        id: 'other',
        title: 'Other chat',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: false,
        publishedWithMe: false,
      };
      const mockRefresh = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation, otherConversation],
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="other"
        />,
      );
      mockRefresh.mockClear();

      /* sharedConversation is listed first, so its Remove from My List button is the first match. */
      fireEvent.click(
        screen.getAllByRole('button', { name: UNSHARE_BUTTON })[0],
      );
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: UNSHARE_BUTTON }),
      );

      expect(discardSharedCatalogItem).toHaveBeenCalledWith('conv1');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockRefresh).toHaveBeenCalledOnce();
      expect(mockShowNotification).toHaveBeenCalledOnce();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('successful discard of the active conversation navigates to root', async () => {
      const mockRefresh = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv1"
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: UNSHARE_BUTTON }),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/');
      });
    });

    it('discarding the open conversation with a literal escape in its name navigates to root', async () => {
      const listId = 'conversations/bucket/gpt-4__50%2525%20done%252FQ1__r1';
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [{ ...sharedConversation, id: listId }],
        refreshConversations: vi.fn().mockResolvedValue(undefined),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conversations/bucket/gpt-4__50%2525%20done%252FQ1__r1"
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: UNSHARE_BUTTON }),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/');
      });
    });

    it('a refreshConversations rejection after a successful discard still shows success, not an error', async () => {
      const mockRefresh = vi
        .fn()
        .mockRejectedValue(new Error('refresh failed'));
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: UNSHARE_BUTTON }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockShowNotification).toHaveBeenCalledOnce();
    });

    it('failed discard keeps the popup open with an inline error and does not refresh or navigate', async () => {
      vi.mocked(discardSharedCatalogItem).mockRejectedValue(new Error('403'));
      const mockRefresh = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: UNSHARE_BUTTON }),
      );

      await waitFor(() => {
        expect(within(dialog).getByText(UNSHARE_ERROR)).toBeTruthy();
      });
      expect(mockRefresh).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('cancel closes the popup without calling the discard API', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: UNSHARE_BUTTON }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: CANCEL_BUTTON }),
      );

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(discardSharedCatalogItem).not.toHaveBeenCalled();
    });
  });

  describe('ConversationPanelView — revoke access', () => {
    const sharedWithMeConversation = {
      id: 'conv1',
      title: 'Shared chat',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: true,
      publishedWithMe: false,
    };

    beforeEach(() => {
      vi.mocked(revokeSharedAccess).mockResolvedValue({ success: true });
      vi.mocked(getShareRecipientsCount).mockResolvedValue({
        itemId: 'conv1',
        recipientsCount: 1,
      });
    });

    /*
     * The count that gates "Revoke access" is fetched when the row's action menu
     * opens, so every test that expects the entry has to open the menu first.
     */
    const openRowMenu = async (id = 'conv1') => {
      fireEvent.click(
        screen.getByRole('button', { name: `action trigger ${id}` }),
      );
      await waitFor(() => expect(getShareRecipientsCount).toHaveBeenCalled());
    };

    /*
     * The default lookup resolves one recipient, so the menu entry carries the
     * counted label; the confirmation's own button keeps the plain one. The
     * count arrives asynchronously after openRowMenu's own wait (which only
     * confirms the request was issued), so the counted label must be awaited
     * here rather than queried synchronously.
     */
    const openRevokeConfirmation = async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: REVOKE_BUTTON_WITH_COUNT }),
      );
      return screen.getByRole('dialog');
    };

    it('owned row menu includes Revoke access once the recipient count resolves', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();

      expect(getShareRecipientsCount).toHaveBeenCalledWith({ itemId: 'conv1' });
      expect(
        screen.getByRole('button', { name: REVOKE_BUTTON_WITH_COUNT }),
      ).toBeTruthy();
    });

    it('does not request the recipient count until the row menu opens', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(getShareRecipientsCount).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: REVOKE_BUTTON })).toBeNull();
      expect(
        screen.queryByRole('button', { name: REVOKE_BUTTON_WITH_COUNT }),
      ).toBeNull();
    });

    it('requests the recipient count once across repeated menu opens', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      await openRowMenu();

      expect(getShareRecipientsCount).toHaveBeenCalledOnce();
    });

    it('shared-with-me row menu does not include Revoke access', async () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [sharedWithMeConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'action trigger conv1' }),
      );

      expect(getShareRecipientsCount).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: REVOKE_BUTTON })).toBeNull();
      expect(screen.getByRole('button', { name: UNSHARE_BUTTON })).toBeTruthy();
    });

    it('published-with-me row menu does not include Revoke access', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [
          {
            ...sharedWithMeConversation,
            sharedWithMe: false,
            publishedWithMe: true,
          },
        ],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'action trigger conv1' }),
      );

      expect(screen.queryByRole('button', { name: REVOKE_BUTTON })).toBeNull();
    });

    it('hides Revoke access for an owned conversation nobody currently holds access to', async () => {
      vi.mocked(getShareRecipientsCount).mockResolvedValue({
        itemId: 'conv1',
        recipientsCount: 0,
      });

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();

      expect(screen.queryByRole('button', { name: REVOKE_BUTTON })).toBeNull();
      expect(
        screen.queryByRole('button', { name: REVOKE_BUTTON_WITH_COUNT }),
      ).toBeNull();
    });

    it('shows the recipient count in the Revoke access label when it is known', async () => {
      vi.mocked(getShareRecipientsCount).mockResolvedValue({
        itemId: 'conv1',
        recipientsCount: 2,
      });

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();

      expect(
        await screen.findByRole('button', { name: REVOKE_BUTTON_WITH_COUNT }),
      ).toBeTruthy();
    });

    it('keeps Revoke access reachable without a count when the lookup fails', async () => {
      vi.mocked(getShareRecipientsCount).mockRejectedValue(new Error('503'));

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();

      expect(
        await screen.findByRole('button', { name: REVOKE_BUTTON }),
      ).toBeTruthy();
    });

    it('clicking Revoke access opens confirmation without calling the revoke API', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();

      expect(within(dialog).getByText(REVOKE_CONFIRM_TITLE)).toBeTruthy();
      expect(revokeSharedAccess).not.toHaveBeenCalled();
    });

    it('confirm calls revokeSharedAccess exactly once and disables the button while pending', async () => {
      let resolveRevoke: (value: { success: boolean }) => void = () =>
        undefined;
      vi.mocked(revokeSharedAccess).mockReturnValue(
        new Promise((resolve) => {
          resolveRevoke = resolve;
        }),
      );

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();
      const confirmButton = within(dialog).getByRole('button', {
        name: REVOKE_BUTTON,
      });

      fireEvent.click(confirmButton);
      expect(confirmButton.hasAttribute('disabled')).toBe(true);
      fireEvent.click(confirmButton);

      await act(async () => {
        resolveRevoke({ success: true });
      });

      expect(revokeSharedAccess).toHaveBeenCalledOnce();
      expect(revokeSharedAccess).toHaveBeenCalledWith('conv1');
    });

    it('successful revoke of the active conversation refreshes, notifies, and does not navigate', async () => {
      const mockRefresh = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();
      fireEvent.click(
        within(dialog).getByRole('button', { name: REVOKE_BUTTON }),
      );

      /*
       * The dialog closes last — after the refresh settles and the notification
       * is raised — so waiting on it is what makes the rest of the chain, the
       * negative navigate assertion included, observable.
       */
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockRefresh).toHaveBeenCalledOnce();
      expect(mockShowNotification).toHaveBeenCalledOnce();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('a refresh failure after a successful revoke still notifies success', async () => {
      const mockRefresh = vi.fn().mockRejectedValue(new Error('offline'));
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();
      fireEvent.click(
        within(dialog).getByRole('button', { name: REVOKE_BUTTON }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockShowNotification).toHaveBeenCalledOnce();
    });

    it('failed revoke keeps the popup open with an inline error and does not refresh', async () => {
      vi.mocked(revokeSharedAccess).mockRejectedValue(new Error('403'));
      const mockRefresh = vi.fn();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        refreshConversations: mockRefresh,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();
      fireEvent.click(
        within(dialog).getByRole('button', { name: REVOKE_BUTTON }),
      );

      await waitFor(() => {
        expect(within(dialog).getByText(REVOKE_ERROR)).toBeTruthy();
      });
      expect(mockRefresh).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('cancel closes the popup without calling the revoke API', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      await openRowMenu();
      const dialog = await openRevokeConfirmation();
      fireEvent.click(
        within(dialog).getByRole('button', { name: CANCEL_BUTTON }),
      );

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(revokeSharedAccess).not.toHaveBeenCalled();
    });

    it('keeps the action and its confirmation reachable under dir="rtl"', async () => {
      document.documentElement.dir = 'rtl';
      try {
        render(<ConversationPanelView {...defaultProps} />);
        await openRowMenu();
        const dialog = await openRevokeConfirmation();
        expect(within(dialog).getByText(REVOKE_CONFIRM_TITLE)).toBeTruthy();
        expect(
          within(dialog).getByRole('button', { name: REVOKE_BUTTON }),
        ).toBeTruthy();
      } finally {
        document.documentElement.dir = 'ltr';
      }
    });
  });
});
