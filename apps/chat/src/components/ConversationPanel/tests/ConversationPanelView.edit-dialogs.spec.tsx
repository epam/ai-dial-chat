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
import ConversationPanelView from '../ConversationPanelView';
import {
  DELETE_CONFIRM_BUTTON,
  mockShowNotification,
  mockGenerateConversationTitle,
  baseContextValue,
  defaultProps,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import { mockNavigate } from './conversation-panel-view-mocks';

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

  describe('ConversationPanelView — single-conversation delete navigation', () => {
    it('navigates to root after deleting the active conversation', async () => {
      render(<ConversationPanelView {...defaultProps} />);

      fireEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/');
      });
    });

    it('does not navigate when deleting a non-active conversation', async () => {
      const secondConversation = {
        id: 'conv2',
        title: 'Chat 2',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: false,
        publishedWithMe: false,
      };

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [baseContextValue.conversations[0], secondConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conv1"
        />,
      );

      const deleteButtons = screen.getAllByRole('button', {
        name: DELETE_CONFIRM_BUTTON,
      });
      fireEvent.click(deleteButtons[1]);

      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('navigates to root when ID comparison requires decodeURIComponent', async () => {
      /*
       * Simulates a conversation whose title contains a space stored as %20 in the API id.
       * getConversationRoute double-encodes to %2520; app.tsx decodes once back to %20.
       * So activeConversationId still contains %20, not a literal space.
       */
      const encodedConversation = {
        id: 'conversations/bucket/gpt-4__My%20Chat.json',
        title: 'My Chat',
        isPinned: false,
        updatedAt: 0,
        sharedWithMe: false,
        publishedWithMe: false,
      };

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [encodedConversation],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conversations/bucket/gpt-4__My%20Chat.json"
        />,
      );

      fireEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/');
      });
    });
  });

  describe('ConversationPanelView — delete of a name with a literal escape', () => {
    it('navigates to root after deleting the open conversation', async () => {
      const listId = 'conversations/bucket/gpt-4__50%2525%20done%252FQ1__r1';
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [
          {
            id: listId,
            title: '50%25 done%2FQ1',
            isPinned: false,
            updatedAt: 0,
            sharedWithMe: false,
            publishedWithMe: false,
          },
        ],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId="conversations/bucket/gpt-4__50%2525%20done%252FQ1__r1"
        />,
      );

      fireEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );
      const dialog = screen.getByRole('dialog');
      fireEvent.click(
        within(dialog).getByRole('button', { name: DELETE_CONFIRM_BUTTON }),
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/');
      });
    });
  });

  describe('ConversationPanelView — rename', () => {
    const RENAME_LABEL = 'buttons.rename';

    it('confirms a duplicated conversation and navigates to the copy', async () => {
      const mockDuplicateConversation = vi
        .fn()
        .mockResolvedValue('conversations/bucket/conv1-copy');
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        duplicateConversation: mockDuplicateConversation,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'buttons.duplicate' }),
      );

      /*
       * getConversationRoute is mocked in this file as a plain `/conversations/`
       * prefix, so the duplicate's id shows up verbatim after it.
       */
      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          '/conversations/conversations/bucket/conv1-copy',
        );
      });
      expect(mockDuplicateConversation).toHaveBeenCalledOnce();
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: 'success',
        title: 'entityNotifications.conversation.duplicatedTitle',
        message: 'entityNotifications.conversation.duplicated',
      });
    });

    it('clicking rename opens the popup with the current title', async () => {
      const user = userEvent.setup();
      render(<ConversationPanelView {...defaultProps} />);

      await user.click(screen.getByRole('button', { name: RENAME_LABEL }));

      const dialog = screen.getByRole('dialog', {
        name: 'Rename Chat',
      });
      expect(
        (within(dialog).getByRole('textbox') as HTMLInputElement).value,
      ).toBe('Chat 1');
    });

    it('confirming rename does not navigate', async () => {
      const mockRenameConversation = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        renameConversation: mockRenameConversation,
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: RENAME_LABEL }));

      const dialog = screen.getByRole('dialog', {
        name: 'Rename Chat',
      });
      fireEvent.change(within(dialog).getByRole('textbox'), {
        target: { value: 'New Title' },
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'buttons.save' }),
      );

      expect(mockRenameConversation).toHaveBeenCalledWith('conv1', 'New Title');
      expect(mockNavigate).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: 'success',
        title: 'entityNotifications.conversation.renamedTitle',
        message: 'entityNotifications.conversation.renamed',
      });
    });

    it('a failed rename keeps the popup open and raises no success notification', async () => {
      const user = userEvent.setup();
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        renameConversation: vi.fn().mockRejectedValue(new Error('boom')),
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      await user.click(screen.getByRole('button', { name: RENAME_LABEL }));

      const dialog = screen.getByRole('dialog', {
        name: 'Rename Chat',
      });
      await user.clear(within(dialog).getByRole('textbox'));
      await user.type(within(dialog).getByRole('textbox'), 'New Title');
      await user.click(
        within(dialog).getByRole('button', { name: 'buttons.save' }),
      );

      expect((await screen.findByRole('alert')).textContent).toBe(
        'conversationPanel.rename.renameError',
      );
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(mockShowNotification).not.toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'success' }),
      );
    });

    it('passes translated popupTitle label to the rename popup', async () => {
      const user = userEvent.setup();
      render(<ConversationPanelView {...defaultProps} />);
      await user.click(screen.getByRole('button', { name: RENAME_LABEL }));

      const dialog = screen.getByRole('dialog', { name: 'Rename Chat' });
      expect(
        within(dialog).getByRole('heading', {
          name: 'Rename Chat',
        }),
      ).toBeTruthy();
    });

    it('wires AI title generation into the real rename popup', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: RENAME_LABEL }));

      fireEvent.click(screen.getByRole('button', { name: 'Rename with AI' }));

      expect(mockGenerateConversationTitle).toHaveBeenCalledWith('conv1');
      await waitFor(() =>
        expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe(
          'AI title',
        ),
      );
    });
  });
});
